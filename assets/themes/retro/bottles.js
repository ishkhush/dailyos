/* PS2 water bottles (round 3). One WebGL canvas draws all of today's bottles: low-poly lathed
   sports bottles with a translucent plastic shell, a pink chrome flip cap and real water inside.

   Water: the inner volume is drawn two-sided and discarded above a plane (fill level + slosh
   angle); where the cut opens, its back faces show through and are shaded as the flat surface.
   Physics and interactions are the UFC bottle's (index.html UfcBottles), stepped at 60 Hz:
     level eases at .055/step · slosh spring w += -a*.05 - w*.045 + (tw - tilt)*-.03 · pointer
     slosh dx*.012 · pointer tilt (x - .5)*.3 · a pour stream while a bottle fills · device tilt
     (opt-in) leans the water the other way.
   Renders on demand (≤ 30 fps) and only while something moves; pauses off screen.
   API: RetroBottles.mount(canvas, { goal, count, reduced }) →
        { set(n), poke(i, x01, dx), leave(i), gravity(rad), resize(), destroy() } */
(function () {
  'use strict';
  const D2R = Math.PI / 180;

  // ── geometry: lathe a profile [[y, r], ...] around y ──────────────────────
  function lathe(prof, sides, cap) {
    const P = [], N = [], I = [];
    const ring = (y, r, ny, nr) => { const b = P.length / 3; for (let s = 0; s <= sides; s++) { const a = s / sides * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); P.push(r * n, y, r * c); N.push(nr * n, ny, nr * c); } return b; };
    for (let k = 0; k < prof.length - 1; k++) {
      const [y0, r0] = prof[k], [y1, r1] = prof[k + 1], dy = y1 - y0, dr = r1 - r0, l = Math.hypot(dy, dr) || 1, ny = -dr / l, nr = dy / l;
      const a = ring(y0, r0, ny, nr), b = ring(y1, r1, ny, nr);
      for (let s = 0; s < sides; s++) I.push(a + s, b + s, a + s + 1, a + s + 1, b + s, b + s + 1);
    }
    if (cap) for (const [y, r, dir] of [[prof[0][0], prof[0][1], -1], [prof[prof.length - 1][0], prof[prof.length - 1][1], 1]]) {
      const c = P.length / 3; P.push(0, y, 0); N.push(0, dir, 0); const a = ring(y, r, dir, 0);
      for (let s = 0; s < sides; s++) dir > 0 ? I.push(c, a + s, a + s + 1) : I.push(c, a + s + 1, a + s);
    }
    return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) };
  }
  // Sports bottle, base at y = 0, 2.32 tall, radius .5 (16 sides: PS2 budget).
  const SHELL = [[0, .4], [.03, .48], [.1, .5], [.42, .5], [.5, .47], [.58, .5], [1.5, .5], [1.62, .46], [1.78, .3], [1.86, .24], [1.95, .24]];
  const WATER = SHELL.slice(0, -2).map(([y, r]) => [Math.max(.035, Math.min(1.8, y)), r * .9]);
  const CAP = [[1.92, .27], [1.95, .29], [2.12, .29], [2.16, .24], [2.18, .12], [2.3, .1], [2.32, .07]];

  const VS = `attribute vec3 aP; attribute vec3 aN;
    uniform mat4 uVP, uM; uniform float uPt;
    varying vec3 vL, vN, vW;
    void main(){ vL = aP; vec4 w = uM * vec4(aP, 1.); vW = w.xyz; vN = mat3(uM) * aN; gl_Position = uVP * w; gl_PointSize = uPt; }`;
  const FS = `precision mediump float;
    uniform int uMode; uniform vec3 uEye; uniform vec4 uPlane; uniform vec4 uTint; uniform float uT;
    varying vec3 vL, vN, vW;
    vec3 ps2(vec3 c){ return clamp(c, 0., 1.); } // 32-bit colour, as the PS2 frame buffer (no PS1 dither)
    void main(){
      vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(vec3(-.45, .8, .55));
      float ndl = max(dot(N, L), 0.), fr = pow(1. - abs(dot(N, V)), 2.);
      if (uMode == 1) { // water
        if (vL.y + vL.x * uPlane.x > uPlane.y) discard;
        vec3 deep = vec3(.03, .22, .5), mid = vec3(.12, .55, .95), top = vec3(.55, .88, 1.);
        float d = clamp((uPlane.y - vL.y) / max(uPlane.y, .2), 0., 1.);
        vec3 c;
        if (gl_FrontFacing) c = mix(mid, deep, d * .85) * (.72 + .38 * ndl) + vec3(.2, .45, .6) * fr * .5;
        else { float rip = sin(vL.x * 9. + uT * 5.) * sin(vL.z * 8. - uT * 4.); c = top * (.88 + .12 * rip); }
        gl_FragColor = vec4(ps2(c), 1.); return;
      }
      if (uMode == 2) { // chrome cap: pink-tinted environment bands
        vec3 R = reflect(-V, N); float e = .5 + .5 * R.y, band = smoothstep(.48, .52, e) * .55 + e * .5;
        vec3 c = mix(vec3(.25, .08, .18), vec3(1., .72, .9), band) * (.7 + .4 * ndl) + pow(max(dot(R, L), 0.), 30.) * .9;
        gl_FragColor = vec4(ps2(c), 1.); return;
      }
      if (uMode == 3) { gl_FragColor = vec4(ps2(uTint.rgb), uTint.a); return; } // stream / splash
      if (uMode == 4) { vec2 q = gl_PointCoord - .5; if (dot(q, q) > .25) discard; gl_FragColor = vec4(ps2(uTint.rgb), uTint.a); return; }
      // plastic shell: fresnel edges, a vertical highlight stripe, the label band
      vec3 R = reflect(-V, N);
      float spec = pow(max(dot(R, normalize(vec3(-.6, .25, .75))), 0.), 22.) * 1.1 + pow(max(dot(R, normalize(vec3(.7, .1, .7))), 0.), 40.) * .35;
      float a = .1 + fr * .55 + spec;
      vec3 c = vec3(.86, .8, 1.) * (.6 + .4 * ndl) + spec;
      if (vL.y > .5 && vL.y < .58) { c = vec3(.94, .38, .7) * (.65 + .45 * ndl) + spec * .6; a = .95; }
      if (vL.y < .1) { c = vec3(.5, .42, .62) * (.6 + .4 * ndl); a = .7; }
      gl_FragColor = vec4(ps2(c) * a, a);
    }`;

  function mat(...ms) { let o = ms[0]; for (let i = 1; i < ms.length; i++) o = mul(o, ms[i]); return o; }
  function mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
  const I4 = () => { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; };
  const T4 = (x, y, z) => { const o = I4(); o[12] = x; o[13] = y; o[14] = z; return o; };
  const RZ = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; };
  const S4 = (x, y, z) => { const o = I4(); o[0] = x; o[5] = y; o[10] = z; return o; };
  function persp(fov, ar, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / ar; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
  function look(e, c) {
    const z = norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x), o = I4();
    o[0] = x[0]; o[4] = x[1]; o[8] = x[2]; o[1] = y[0]; o[5] = y[1]; o[9] = y[2]; o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
    o[12] = -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]); o[13] = -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]); o[14] = -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]);
    return o;
  }
  const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  function mount(canvas, opts = {}) {
    const goal = opts.goal || 3, RM = !!opts.reduced;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    const U = n => gl.getUniformLocation(pr, n), u = { VP: U('uVP'), M: U('uM'), Pt: U('uPt'), Mode: U('uMode'), Eye: U('uEye'), Plane: U('uPlane'), Tint: U('uTint'), T: U('uT') };
    const aP = gl.getAttribLocation(pr, 'aP'), aN = gl.getAttribLocation(pr, 'aN');
    const mesh = g => { const m = { n: g.I.length, p: gl.createBuffer(), q: gl.createBuffer(), i: gl.createBuffer() }; gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.bufferData(gl.ARRAY_BUFFER, g.P, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, m.q); gl.bufferData(gl.ARRAY_BUFFER, g.N, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.I, gl.STATIC_DRAW); return m; };
    const M = { shell: mesh(lathe(SHELL, 16, false)), water: mesh(lathe(WATER, 16, true)), cap: mesh(lathe(CAP, 16, true)), stream: mesh(lathe([[0, .05], [1, .05]], 6, false)) };
    const ptBuf = gl.createBuffer(), ptN = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ptN); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(64 * 3).fill(0), gl.STATIC_DRAW);
    const bind = m => { gl.bindBuffer(gl.ARRAY_BUFFER, m.p); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, m.q); gl.enableVertexAttribArray(aN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i); };

    let count = Math.max(0, Math.min(goal, opts.count | 0)), G = 0, raf = 0, last = 0, acc = 0, t = 0, visible = true, dead = false;
    const B = Array.from({ length: goal }, (_, i) => ({ l: i < count ? 1 : 0, a: 0, w: 0, tilt: 0, tw: 0, gv: 0, pour: 0, drops: [], bub: Array.from({ length: 7 }, (_, k) => ({ s: (k * .37) % 1, x: ((k * 37) % 9) / 9 - .5, z: ((k * 53) % 7) / 7 - .5 })) }));
    const SP = 1.32; let sp = SP, X0 = -(goal - 1) * SP / 2;

    function step() { // one 60 Hz physics step
      for (let i = 0; i < goal; i++) {
        const o = B[i], tgt = i < count ? 1 : 0;
        if (RM) { o.l = tgt; o.a = o.w = o.tilt = 0; continue; }
        const was = o.l; o.l += (tgt - o.l) * .055; if (Math.abs(tgt - o.l) < .002) o.l = tgt;
        o.w += -o.a * .05 - o.w * .045 + (o.tw - o.tilt) * -.03; o.a = Math.max(-.6, Math.min(.6, o.a + o.w)); o.tilt += (o.tw - o.tilt) * .12;
        const dg = (G - o.gv) * .1; o.gv += dg; o.w -= dg * .25;
        o.pour = tgt === 1 && o.l < .985 ? 1 : Math.max(0, o.pour - .08);
        if (o.pour > 0) o.w += Math.sin(t * 11) * .004;
        if (was < .97 && o.l >= .97 && tgt === 1) for (let k = 0; k < 9; k++) o.drops.push({ x: (Math.random() - .5) * .5, y: 1.72, z: (Math.random() - .5) * .3, vx: (Math.random() - .5) * 1.6, vy: 1.6 + Math.random() * 1.4, life: .45 });
        for (const d of o.drops) { d.vy -= 9.8 / 60; d.x += d.vx / 60; d.y += d.vy / 60; d.life -= 1 / 60; }
        o.drops = o.drops.filter(d => d.life > 0);
        for (const b of o.bub) b.s = (b.s + (.0035 + (b.x + .5) * .002) * (o.l > .05 ? 1 : 0)) % 1;
      }
    }
    const busy = () => B.some((o, i) => Math.abs((i < count ? 1 : 0) - o.l) > .001 || Math.abs(o.w) > .0004 || Math.abs(o.a) > .002 || Math.abs(o.tilt - o.tw) > .002 || o.pour > 0 || o.drops.length || o.tw !== 0);

    let W = 0, H = 0, VP = null, eye = [0, 1.9, 6.2];
    function resize() {
      const r = canvas.getBoundingClientRect();
      [W, H] = PS2.ps2Size(Math.max(1, r.width), Math.max(1, r.height));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      // Fit three bottles across and one bottle tall; then spread them so each sits over the
      // middle of its third (the tap targets are equal thirds of the canvas).
      const ar = W / H, fov = 24 * D2R, tn = Math.tan(fov / 2), d = Math.max((goal * SP + .1) / 2 / tn / ar, 1.36 / tn);
      sp = Math.max(SP, 2 * d * tn * ar / goal); X0 = -(goal - 1) * sp / 2;
      eye = [0, 1.62, d]; VP = mul(persp(fov, ar, .1, 60), look(eye, [0, 1.14, 0]));
      draw();
    }
    function draw() {
      if (!VP) return;
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(u.VP, false, VP); gl.uniform3fv(u.Eye, eye); gl.uniform1f(u.T, t);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      for (let i = 0; i < goal; i++) {
        const o = B[i], base = mat(T4(X0 + i * sp, 0, 0), RZ(-o.tilt)), h = .04 + o.l * 1.72, th = Math.tan(o.a - o.tilt);
        // water (opaque, two-sided: back faces through the cut are the surface)
        gl.disable(gl.BLEND); gl.depthMask(true);
        if (o.l > .012) { bind(M.water); gl.disable(gl.CULL_FACE); gl.uniform1i(u.Mode, 1); gl.uniform4f(u.Plane, th, h, 0, o.l); gl.uniformMatrix4fv(u.M, false, base); gl.drawElements(gl.TRIANGLES, M.water.n, gl.UNSIGNED_SHORT, 0); }
        // cap
        bind(M.cap); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.uniform1i(u.Mode, 2); gl.uniformMatrix4fv(u.M, false, base); gl.drawElements(gl.TRIANGLES, M.cap.n, gl.UNSIGNED_SHORT, 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        // pour stream from the neck to the surface
        if (o.pour > 0 && !RM) {
          const wob = Math.sin(t * 14) * .03, top = 1.9, len = Math.max(.02, top - h);
          bind(M.stream); gl.uniform1i(u.Mode, 3); gl.uniform4f(u.Tint, .45 * o.pour, .78 * o.pour, 1 * o.pour, .85 * o.pour);
          gl.uniformMatrix4fv(u.M, false, mat(base, T4(wob, h, 0), S4(1 + (1 - o.l) * .6, len, 1))); gl.drawElements(gl.TRIANGLES, M.stream.n, gl.UNSIGNED_SHORT, 0);
        }
        // bubbles and splash droplets (point sprites)
        const pts = [];
        if (o.l > .05 && !RM) for (const b of o.bub) { const y = .08 + b.s * (h - .14); pts.push(b.x * .55, y, .42 + b.z * .05); }
        const nb = pts.length / 3;
        for (const d of o.drops) pts.push(d.x, d.y, d.z);
        if (pts.length) {
          gl.disable(gl.DEPTH_TEST); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
          gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, ptN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);
          gl.uniformMatrix4fv(u.M, false, base); gl.uniform1i(u.Mode, 4);
          if (nb) { gl.uniform1f(u.Pt, Math.max(2, H / 70)); gl.uniform4f(u.Tint, .55, .6, .65, .55); gl.drawArrays(gl.POINTS, 0, nb); }
          if (pts.length / 3 > nb) { gl.uniform1f(u.Pt, Math.max(2, H / 55)); gl.uniform4f(u.Tint, .6, .85, 1, .95); gl.drawArrays(gl.POINTS, nb, pts.length / 3 - nb); }
          gl.enable(gl.DEPTH_TEST);
        }
        // the plastic: back faces, then front faces
        bind(M.shell); gl.uniform1i(u.Mode, 0); gl.uniformMatrix4fv(u.M, false, base); gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT); gl.drawElements(gl.TRIANGLES, M.shell.n, gl.UNSIGNED_SHORT, 0);
        gl.cullFace(gl.BACK); gl.drawElements(gl.TRIANGLES, M.shell.n, gl.UNSIGNED_SHORT, 0);
        gl.depthMask(true);
      }
    }
    function frame(ts) {
      raf = 0; if (dead) return;
      if (held()) { last = 0; return; } // the intro is playing over the page: hold still, resume on intro-done
      const dt = last ? Math.min(.1, (ts - last) / 1000) : 1 / 30;
      if (last && ts - last < 32) { raf = requestAnimationFrame(frame); return; } // ≤ 30 fps
      last = ts; acc += dt;
      while (acc >= 1 / 60) { acc -= 1 / 60; t += 1 / 60; step(); }
      draw();
      if (busy() && visible) raf = requestAnimationFrame(frame); else last = 0;
    }
    const held = () => document.documentElement.classList.contains('retro-intro');
    const kick = () => { if (!raf && !dead && visible && !held()) raf = requestAnimationFrame(frame); };
    const offIntro = window.Retro && window.Retro.on ? window.Retro.on('intro-done', () => kick()) : null;
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) kick(); }) : null;
    if (io) io.observe(canvas);
    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => resize()) : null;
    if (ro) ro.observe(canvas);
    resize(); kick();
    return {
      set(n) { n = Math.max(0, Math.min(goal, n)); if (n === count) return; count = n; if (!RM) B.forEach(o => { o.w += .16; }); kick(); if (RM) { step(); draw(); } },
      poke(i, x01, dx) { const o = B[i]; if (!o || RM) return; o.w += (dx || 0) * .012; o.tw = (x01 - .5) * .3; kick(); },
      leave(i) { const o = B[i]; if (o) { o.tw = 0; kick(); } },
      gravity(g) { G = RM ? 0 : Math.max(-.6, Math.min(.6, g || 0)); kick(); },
      resize, destroy() { dead = true; if (offIntro) offIntro(); if (raf) cancelAnimationFrame(raf); if (io) io.disconnect(); if (ro) ro.disconnect(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); },
      _state: () => B.map(o => ({ l: +o.l.toFixed(3), a: +o.a.toFixed(3) })),
    };
  }
  window.RetroBottles = { mount };
})();
