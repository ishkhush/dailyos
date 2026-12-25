/* PS2 props (round 4). One small WebGL renderer for the physical objects on the pages. Round 4a
   has one prop, the barbell on a rack (Home → Today's mission); round 4b adds the page props
   (scale, memory card) to the same renderer.
   Look: flat-shaded low-poly meshes (12–16 sides), chrome by environment bands, painted parts
   with a key light and a rim, 32-bit colour at the PS2 line count (no dither: that was PS1).
   Renders on demand (≤ 30 fps) only while something moves; pauses off screen.
   API: RetroProps.mount(canvas, 'barbell', { reduced, locked, rest, onImpact }) →
        { lift(p 0..1), drop(), lock(), unlock(), set({ rest }), resize(), destroy(), _state() } */
(function () {
  'use strict';
  const D2R = Math.PI / 180;
  // ── geometry: flat-shaded triangle soup [x,y,z] + per-face normals ────────
  function soup() {
    const P = [], N = [], K = [];
    const tri = (a, b, c, k) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
      for (const p of [a, b, c]) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); K.push(k); }
    };
    return { P, N, K, tri, quad: (a, b, c, d, k) => { tri(a, b, c, k); tri(a, c, d, k); } };
  }
  // Lathe a profile [[x, r], ...] around the X axis (bars, sleeves, plates); kind k per segment.
  function latheX(S, prof, sides, k, x0 = 0, y0 = 0, z0 = 0, rot = 0) {
    const at = (x, r, s) => { const a = s / sides * Math.PI * 2 + rot; return [x0 + x, y0 + r * Math.cos(a), z0 + r * Math.sin(a)]; };
    for (let i = 0; i < prof.length - 1; i++) {
      const [xa, ra] = prof[i], [xb, rb] = prof[i + 1], kk = Array.isArray(k) ? k[i] : k;
      for (let s = 0; s < sides; s++) {
        const p0 = at(xa, ra, s), p1 = at(xa, ra, s + 1), p2 = at(xb, rb, s + 1), p3 = at(xb, rb, s);
        if (ra < 1e-4) S.tri(p0, p2, p3, kk); else if (rb < 1e-4) S.tri(p0, p1, p2, kk); else S.quad(p0, p1, p2, p3, kk); // outward for x rising
      }
    }
  }
  function box(S, c, h, k) { // centre c, half-extents h
    const [x, y, z] = c, [a, b, d] = h, v = (i, j, l) => [x + i * a, y + j * b, z + l * d];
    S.quad(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), k); S.quad(v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), k);
    S.quad(v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1), k); S.quad(v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1), k);
    S.quad(v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), k); S.quad(v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), k);
  }
  // Kinds (shader materials): 0 chrome, 1 knurled bar, 2 bumper plate (pink), 3 iron plate,
  // 4 plate hub/text ring, 5 rack steel, 6 platform, 7 rubber hook liner.
  function barbell() { // the bar group: everything that moves with the lift
    const S = soup();
    latheX(S, [[-1.12, 0], [-1.12, .05], [-.74, .05], [-.74, .028], [-.2, .028]], 14, [0, 0, 0, 0], 0);
    latheX(S, [[-.2, .028], [.2, .028]], 14, 1);
    latheX(S, [[.2, .028], [.74, .028], [.74, .05], [1.12, .05], [1.12, 0]], 14, 0);
    for (const sg of [-1, 1]) {
      // The left side is the mirror: x flips and the profile runs backwards, so faces stay outward.
      const side = prof => sg > 0 ? prof : prof.map(([dx, rr]) => [-dx, rr]).reverse();
      const plate = (x, w, r, k) => latheX(S, side([[0, .052], [0, r * .82], [0, r], [w, r], [w, r * .82], [w, .052]]), 16, k, sg * x, 0, 0, Math.PI / 16);
      plate(.76, .085, .45, 2); plate(.85, .06, .34, 3); plate(.915, .045, .26, 3);
      latheX(S, side([[0, .052], [0, .085], [.05, .085], [.05, .052]]), 12, 0, sg * .97); // collar
    }
    return S;
  }
  function rack() {
    const S = soup();
    for (const sg of [-1, 1]) {
      box(S, [sg * .6, .95, -.12], [.045, .95, .045], 5);
      box(S, [sg * .6, 1.92, -.12], [.06, .02, .06], 0);           // top cap
      box(S, [sg * .6, .975, -.05], [.04, .02, .07], 7);           // J-hook seat
      box(S, [sg * .6, 1.01, .02], [.04, .055, .012], 5);          // J-hook lip
      box(S, [sg * .6, .02, -.12], [.16, .02, .2], 5);             // foot
      box(S, [sg * .6, 1.58, -.04], [.03, .03, .16], 0);           // safety pin (the lock height)
    }
    box(S, [0, 1.92, -.12], [.6, .025, .03], 5);                    // cross member
    box(S, [0, -.015, 0], [1.4, .035, .62], 6);                     // lifting platform
    return S;
  }
  const VS = `attribute vec3 aP; attribute vec3 aN; attribute float aK;
    uniform mat4 uVP, uM; uniform float uWhip;
    varying vec3 vN, vW, vL; varying float vK;
    void main(){
      vec3 p = aP; float x = clamp(abs(p.x) / 1.12, 0., 1.);
      p.y -= uWhip * x * x;                       // bar whip: the ends lag the hands
      vec4 w = uM * vec4(p, 1.); vW = w.xyz; vL = aP; vN = mat3(uM) * aN; vK = aK; gl_Position = uVP * w; }`;
  const FS = `precision mediump float;
    uniform vec3 uEye; uniform float uGlow, uCool;
    varying vec3 vN, vW, vL; varying float vK;
    vec3 ps2(vec3 c){ return clamp(c, 0., 1.); } // 32-bit colour, as the PS2 frame buffer (no PS1 dither)
    void main(){
      vec3 N = normalize(vN), V = normalize(uEye - vW), L = normalize(vec3(-.5, .75, .6)), R = reflect(-V, N);
      float ndl = max(dot(N, L), 0.), rim = pow(1. - max(dot(N, V), 0.), 2.5), sp = pow(max(dot(R, L), 0.), 24.);
      int k = int(vK + .5); vec3 c;
      if (k == 0 || k == 1) { // chrome: horizon bands of the room (lavender floor, pink neon ceiling strip)
        float e = .5 + .5 * R.y, band = smoothstep(.47, .53, e);
        c = mix(vec3(.16, .12, .2), vec3(.92, .88, 1.), band * .8 + e * .25) + vec3(1., .5, .8) * smoothstep(.86, .9, e) * .35 + sp;
        if (k == 1) c *= .62 + .18 * step(.5, fract(vL.x * 60.)); // knurling
      } else if (k == 2) { // pink bumper: matte rubber, a bright rim on the edge
        c = vec3(.86, .26, .55) * (.34 + .72 * ndl) + rim * vec3(1., .6, .85) * .5;
        c = mix(c, vec3(1., .55, .82), uGlow * (.35 + .65 * rim));
      } else if (k == 3) { c = vec3(.2, .17, .25) * (.4 + .7 * ndl) + sp * .6 + rim * .15; }
      else if (k == 5) { c = vec3(.27, .24, .32) * (.38 + .68 * ndl) + sp * .35 + rim * vec3(.5, .4, .6) * .35; }
      else if (k == 6) { // platform: dark rubber with a pink edge line and a lavender grid
        vec2 g = abs(fract(vL.xz * 2.5) - .5); float line = step(.47, max(g.x, g.y));
        c = vec3(.1, .08, .13) * (.7 + .3 * ndl) + line * vec3(.35, .22, .45) * .5;
        c += vec3(.9, .3, .6) * step(1.36, abs(vL.x)) * .6;
      } else { c = vec3(.08, .07, .1) * (.6 + .4 * ndl); }
      c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.75, .85, 1.1), uCool * .6); // rest day: cool and quiet
      gl_FragColor = vec4(ps2(c), 1.);
    }`;
  function mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
  const I4 = () => { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; };
  const T4 = (x, y, z) => { const o = I4(); o[12] = x; o[13] = y; o[14] = z; return o; };
  const RZ = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; };
  function persp(fov, ar, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / ar; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
  function look(e, c) {
    const z = norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x), o = I4();
    o[0] = x[0]; o[4] = x[1]; o[8] = x[2]; o[1] = y[0]; o[5] = y[1]; o[9] = y[2]; o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
    o[12] = -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]); o[13] = -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]); o[14] = -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]);
    return o;
  }
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  const Y_RACK = 1.04, Y_LOCK = 1.645; // bar centre on the J-hooks / on the safety pins
  function mount(canvas, kind, opts = {}) {
    if (kind !== 'barbell') return null;
    const RM = !!opts.reduced;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    const U = n => gl.getUniformLocation(pr, n), u = { VP: U('uVP'), M: U('uM'), Whip: U('uWhip'), Eye: U('uEye'), Glow: U('uGlow'), Cool: U('uCool') };
    const at = { P: gl.getAttribLocation(pr, 'aP'), N: gl.getAttribLocation(pr, 'aN'), K: gl.getAttribLocation(pr, 'aK') };
    const mesh = S => {
      const m = { n: S.P.length / 3, b: [] };
      for (const [arr, loc, sz] of [[S.P, at.P, 3], [S.N, at.N, 3], [S.K, at.K, 1]]) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); m.b.push([b, loc, sz]); }
      return m;
    };
    const draw1 = m => { for (const [b, loc, sz] of m.b) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, 0, 0); } gl.drawArrays(gl.TRIANGLES, 0, m.n); };
    const M = { bar: mesh(barbell()), rack: mesh(rack()) };

    // State: y is the bar height (0 racked … 1 locked); the hands drive it while held, a spring
    // takes it home otherwise. whip follows acceleration; glow lights the plates when locked.
    const S = { y: opts.locked ? 1 : 0, v: 0, goal: opts.locked ? 1 : 0, held: false, whip: 0, wv: 0, tilt: 0, glow: opts.locked ? 1 : 0, locked: !!opts.locked, cool: opts.rest ? 1 : 0, coolGoal: opts.rest ? 1 : 0, settle: 0 };
    let raf = 0, last = 0, visible = true, dead = false, W = 0, H = 0, VP = null, eye = [0, 0, 0];
    function step(dt) {
      const prevV = S.v;
      if (S.held) { const ny = S.goal; S.v = (ny - S.y) / Math.max(dt, 1e-3); S.y = ny; }
      else if (RM) { S.y = S.goal; S.v = 0; }
      else if (S.locked) { S.v += (420 * (S.goal - S.y) - 24 * S.v) * dt; S.y += S.v * dt; } // snaps up onto the pins, a small settle
      else { // dropped: falls under gravity, bounces once off the J-hooks
        S.v -= 9 * dt; S.y += S.v * dt;
        if (S.y <= 0) { S.y = 0; if (S.v < -.45) { if (opts.onImpact) opts.onImpact(Math.min(1, -S.v / 2.6)); S.v = -S.v * .22; } else S.v = 0; }
      }
      const acc = (S.v - prevV) / Math.max(dt, 1e-3);
      if (RM) { S.whip = 0; S.wv = 0; } else { S.wv += (-260 * S.whip - 9 * S.wv - acc * .0016) * dt; S.whip += S.wv * dt; S.whip = Math.max(-.06, Math.min(.06, S.whip)); }
      S.glow += ((S.locked ? 1 : 0) - S.glow) * Math.min(1, dt * (RM ? 60 : 8));
      S.cool += (S.coolGoal - S.cool) * Math.min(1, dt * (RM ? 60 : 6));
      S.tilt = RM ? 0 : S.held ? Math.sin(performance.now() / 70) * .006 * S.y : S.tilt * .9;
    }
    const busy = () => S.held || Math.abs(S.goal - S.y) > .001 || Math.abs(S.v) > .002 || Math.abs(S.whip) > .0005 || Math.abs(S.wv) > .005 || Math.abs((S.locked ? 1 : 0) - S.glow) > .01 || Math.abs(S.coolGoal - S.cool) > .01 || (!S.locked && S.y > 0);
    function resize() {
      const r = canvas.getBoundingClientRect();
      [W, H] = PS2.ps2Size(Math.max(1, r.width), Math.max(1, r.height));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const ar = W / H, fov = 28 * D2R, tn = Math.tan(fov / 2);
      const d = Math.max(1.5 / tn / ar, 1.0 / tn); // fit the plates across and the rack tall
      eye = [d * .3, 1.62, d]; VP = mul(persp(fov, ar, .1, 40), look(eye, [0, 1.18, 0]));
      draw();
    }
    function draw() {
      if (!VP) return;
      gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.uniformMatrix4fv(u.VP, false, VP); gl.uniform3fv(u.Eye, eye); gl.uniform1f(u.Cool, S.cool);
      gl.uniform1f(u.Whip, 0); gl.uniform1f(u.Glow, 0); gl.uniformMatrix4fv(u.M, false, I4()); draw1(M.rack);
      const y = Y_RACK + (Y_LOCK - Y_RACK) * S.y;
      gl.uniform1f(u.Whip, S.whip); gl.uniform1f(u.Glow, S.glow); gl.uniformMatrix4fv(u.M, false, mul(T4(0, y, 0), RZ(S.tilt))); draw1(M.bar);
    }
    function frame(ts) {
      raf = 0; if (dead) return;
      if (held()) { last = 0; return; } // the intro is playing over the page: hold still, resume on intro-done
      if (last && ts - last < 32) { raf = requestAnimationFrame(frame); return; } // ≤ 30 fps
      const dt = last ? Math.min(.05, (ts - last) / 1000) : 1 / 30; last = ts;
      const n = Math.max(1, Math.round(dt / (1 / 120))); for (let i = 0; i < n; i++) step(dt / n);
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
    const ease = p => 1 - Math.pow(1 - p, 2.2);
    return {
      lift(p) { S.held = true; S.locked = false; S.goal = ease(Math.max(0, Math.min(1, p))) * .92; kick(); },
      drop() { S.held = false; S.locked = false; S.goal = 0; kick(); if (RM) { step(1 / 30); draw(); } },
      lock() { S.held = false; S.locked = true; S.goal = 1; if (!RM) S.v = Math.max(S.v, 3.2); kick(); if (RM) { step(1 / 30); draw(); } },
      unlock() { S.held = false; S.locked = false; S.goal = 0; S.v = 0; kick(); if (RM) { step(1 / 30); draw(); } },
      set(o) { if ('rest' in o) { S.coolGoal = o.rest ? 1 : 0; kick(); } if (RM) { step(1 / 30); draw(); } },
      resize, destroy() { dead = true; if (offIntro) offIntro(); if (raf) cancelAnimationFrame(raf); if (io) io.disconnect(); if (ro) ro.disconnect(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); },
      _state: () => ({ y: +S.y.toFixed(3), locked: S.locked, glow: +S.glow.toFixed(2), tris: (M.bar.n + M.rack.n) / 3 }),
    };
  }
  window.RetroProps = { mount };
})();
