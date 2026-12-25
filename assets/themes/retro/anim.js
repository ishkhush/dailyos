/* Retro mockup v3: how Ish moves. A small keyframe system that works the way a Blender
   animator does, hand-keyed (no motion capture):

   - Clips are key poses on frames (30 fps). Every channel gets its own F-curve through the
     frames it is keyed on, with auto-clamped Bézier handles: smooth through the keys, flat
     at extremes, no overshoot between keys (Fritsch–Carlson). Keys can be linear or
     constant, and `flat` gives a key an ease (a stop). Loops use cyclic handles.
   - Per-bone frame offsets make joints break in sequence (overlap, follow-through).
   - Layers: a base (idle, or a locomotion body cycle), gestures over it with a crossfade
     (quaternion slerp per bone), additive layers (talk, look).
   - IK feet: each leg is solved analytically to a foot controller [x, y, z, roll, yaw, toe,
     knee] (px from the bind pose; roll > 0 lifts the heel about the ball, < 0 the toe about
     the heel), so planted feet never slide and knees bend over the feet.
   - Aim (the finale point at the lens) and look-at (head and neck share 30/70).
   - A footstep planner plants feet along a root path (intro run, drag, walk).
   - The Home card director: energy idles, gestures, zoom and ¾ turns, springs on the head.
   Clips themselves live in clips.js. Pose units: degrees per bone (ish.js conventions),
   hips and feet in card px. */
(function () {
  'use strict';
  const FPS = 30, D2R = Math.PI / 180;
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
  const ease = { lin: t => t, io: t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, out: t => 1 - Math.pow(1 - t, 3), in: t => t * t * t, expo: t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t), snap: t => 1 - Math.pow(1 - t, 5) };
  const Qt = () => window.PS2.quat;
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  };
  const ID = [0, 0, 0, 1];

  // ── F-curves ─────────────────────────────────────────────────────────────
  // keys: [{ f, v, i: 'bez' | 'lin' | 'const' (into the next key), flat }], sorted, unique f.
  function curve(keys, cyclic, len) {
    const n = keys.length, F = keys.map(k => k.f), Vv = keys.map(k => k.v), m = new Float64Array(n);
    if (n === 1) return () => Vv[0];
    const prev = k => k > 0 ? [F[k - 1], Vv[k - 1]] : cyclic ? [F[n - 1] - len, Vv[n - 1]] : null;
    const next = k => k < n - 1 ? [F[k + 1], Vv[k + 1]] : cyclic ? [F[0] + len, Vv[0]] : null;
    for (let k = 0; k < n; k++) {
      if (keys[k].flat) continue;
      const p = prev(k), q = next(k); if (!p || !q) continue;
      if ((Vv[k] - p[1]) * (q[1] - Vv[k]) <= 0) continue; // extreme or plateau: flat handle
      m[k] = (q[1] - p[1]) / (q[0] - p[0]);
    }
    const segs = cyclic ? n : n - 1;
    for (let k = 0; k < segs; k++) { // no overshoot inside a segment
      const k2 = (k + 1) % n, h = (k2 > k ? F[k2] : F[k2] + len) - F[k], d = (Vv[k2] - Vv[k]) / h;
      if (d === 0) { m[k] = 0; m[k2] = 0; continue; }
      const a = m[k] / d, b = m[k2] / d, s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[k] = t * a * d; m[k2] = t * b * d; }
    }
    return f => {
      if (cyclic) f = ((f % len) + len) % len;
      else { if (f <= F[0]) return Vv[0]; if (f >= F[n - 1]) return Vv[n - 1]; }
      let k;
      if (cyclic && (f < F[0] || f >= F[n - 1])) k = n - 1;
      else { k = 0; while (k < n - 2 && F[k + 1] <= f) k++; }
      const k2 = (k + 1) % n, f0 = F[k], f1 = k2 > k ? F[k2] : F[k2] + len, ff = f < f0 ? f + len : f;
      const h = f1 - f0, t = (ff - f0) / h, ip = keys[k].i;
      if (ip === 'const') return Vv[k];
      if (ip === 'lin') return Vv[k] + (Vv[k2] - Vv[k]) * t;
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * Vv[k] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * Vv[k2] + (t3 - t2) * h * m[k2];
    };
  }

  // ── clips ────────────────────────────────────────────────────────────────
  // spec: { keys: [[frame, pose, { i, flat }]], len?, loop?, offsets: { bone | 'hips' | 'feetR': frames },
  //         events: [[frame, name]], face?: yaw the card turns him to, label?, ... }
  // pose: { rot: { bone: [rx, ry, rz] }, hips: [x, y, z], feet: { R: [...], L: [...] },
  //         root: [x, y, z (m), pitch (deg)], face, look, aim, ... (scalars) }
  function walk(o, path, fn) { for (const k in o) { const v = o[k]; if (Array.isArray(v) || typeof v === 'number') fn(path.concat(k), v); else if (v && typeof v === 'object') walk(v, path.concat(k), fn); } }
  function put(o, path, idx, v) { let p = o; for (let i = 0; i < path.length - 1; i++) p = p[path[i]] || (p[path[i]] = {}); const k = path[path.length - 1]; if (idx < 0) p[k] = v; else (p[k] || (p[k] = []))[idx] = v; }
  function clip(spec) {
    const loop = !!spec.loop, len = spec.len != null ? spec.len : spec.keys[spec.keys.length - 1][0], off = spec.offsets || {};
    const chans = new Map();
    for (const [f, pose, o = {}] of spec.keys) walk(pose, [], (path, val) => {
      const add = (idx, v) => { const id = path.join('.') + '#' + idx; let c = chans.get(id); if (!c) chans.set(id, c = { path, idx, keys: [] }); const k = c.keys.find(q => q.f === f); if (k) { k.v = v; k.i = o.i; k.flat = o.flat; } else c.keys.push({ f, v, i: o.i, flat: o.flat }); };
      if (Array.isArray(val)) val.forEach((x, i) => { if (x != null) add(i, x); }); else add(-1, val);
    });
    const curves = [...chans.values()].map(c => {
      c.keys.sort((a, b) => a.f - b.f); c.ev = curve(c.keys, loop, len);
      const h = c.path[0]; c.off = h === 'rot' ? (off[c.path[1]] || 0) : h === 'feet' ? (off['feet' + c.path[1]] || 0) : (off[h] || 0);
      return c;
    });
    return Object.assign({}, spec, {
      len, dur: len / FPS, loop, events: (spec.events || []).map(([f, n]) => [f / FPS, n]),
      sample(t) {
        const f = t * FPS, out = {};
        for (const c of curves) { let ff = f - c.off; if (!loop) ff = clamp(ff, 0, len); put(out, c.path, c.idx, c.ev(ff)); }
        return out;
      },
    });
  }
  // Pose helpers for authoring: merge (later wins per bone), add (sum per bone).
  function merge(...ps) {
    const o = { rot: {} };
    for (const p of ps) if (p) for (const k in p) { if (k === 'rot') Object.assign(o.rot, p.rot); else if (k === 'feet') o.feet = Object.assign({}, o.feet, p.feet); else o[k] = p[k]; }
    return o;
  }
  function add(...ps) {
    const o = { rot: {} };
    for (const p of ps) if (p) for (const k in p) {
      const v = p[k];
      if (k === 'rot') for (const b in v) { const a = o.rot[b] || (o.rot[b] = [0, 0, 0]); for (let i = 0; i < 3; i++) a[i] += v[b][i] || 0; }
      else if (k === 'feet') { o.feet = o.feet || {}; for (const s in v) { const a = o.feet[s] ? o.feet[s].slice() : []; v[s].forEach((x, i) => { if (x != null) a[i] = (a[i] || 0) + x; }); o.feet[s] = a; } }
      else if (Array.isArray(v)) { const a = o[k] ? o[k].slice() : []; v.forEach((x, i) => { a[i] = (a[i] || 0) + x; }); o[k] = a; }
      else if (typeof v === 'number') o[k] = (o[k] || 0) + v;
    }
    return o;
  }
  const scale = (p, s) => add(...[p].map(q => { const o = {}; for (const k in q) { const v = q[k]; if (k === 'rot') { o.rot = {}; for (const b in v) o.rot[b] = v[b].map(x => x * s); } else if (k === 'feet') { o.feet = {}; for (const f in v) o.feet[f] = v[f].map(x => x == null ? x : x * s); } else if (Array.isArray(v)) o[k] = v.map(x => x * s); else if (typeof v === 'number') o[k] = v * s; } return o; }));

  // ── layers → one pose ─────────────────────────────────────────────────────
  // layers: [{ p: pose, w = 1, add = false }] bottom to top. Rotations blend as quaternions.
  function compose(layers) {
    const Q = Qt(), q = {}, eul = {}, hips = [0, 0, 0], feet = {}, ik = {}, s = {};
    for (const L of layers) {
      const p = L.p, w = L.w == null ? 1 : L.w;
      if (!p || w <= 0) continue;
      if (p.rot) for (const b in p.rot) {
        const r = p.rot[b], e = eul[b] || (eul[b] = [0, 0, 0]);
        if (L.add) { const a = Q.euler(r[0] * w, r[1] * w, r[2] * w); q[b] = q[b] ? Q.mul(q[b], a) : a; for (let i = 0; i < 3; i++) e[i] += r[i] * w; }
        else { const t = Q.euler(r[0], r[1], r[2]); q[b] = w >= 1 ? t : Q.slerp(q[b] || ID, t, w); for (let i = 0; i < 3; i++) e[i] = lerp(e[i], r[i], w); }
      }
      if (p.hips) for (let i = 0; i < 3; i++) hips[i] = L.add ? hips[i] + (p.hips[i] || 0) * w : lerp(hips[i], p.hips[i] || 0, w);
      if (p.feet) for (const S in p.feet) {
        const f = p.feet[S];
        if (L.add) { if (feet[S]) f.forEach((x, i) => { if (x != null) feet[S][i] = (feet[S][i] || 0) + x * w; }); continue; }
        if (feet[S]) { const o = feet[S].slice(); f.forEach((x, i) => { if (x != null) o[i] = o[i] == null ? x : lerp(o[i], x, w); }); feet[S] = o; ik[S] = lerp(ik[S], 1, w); }
        else { feet[S] = f.slice(); ik[S] = w; }
      }
      for (const k in p) {
        if (k === 'rot' || k === 'hips' || k === 'feet') continue;
        const v = p[k];
        if (typeof v === 'number') s[k] = L.add ? (s[k] || 0) + v * w : lerp(s[k] || 0, v, w);
        else if (Array.isArray(v)) { const a = s[k] || v.map(() => 0); s[k] = v.map((x, i) => L.add ? (a[i] || 0) + x * w : lerp(a[i] || 0, x, w)); }
      }
    }
    return { q, eul, hips, feet, ik, s };
  }

  // ── forward kinematics in quaternion form: world(b) = (q, t), x ↦ q·x + t ──
  function fk(model, C) {
    const Q = Qt(), N = model.names, out = new Array(N.length);
    for (let i = 0; i < N.length; i++) {
      const ql = C.q[N[i]] || ID, p = model.pivots[i], rp = Q.rot(ql, p);
      let tl = [p[0] - rp[0], p[1] - rp[1], p[2] - rp[2]];
      if (i === 0) tl = V.add(tl, C.hips);
      const par = model.parent[i];
      out[i] = par < 0 ? { q: ql, t: tl } : { q: Q.mul(out[par].q, ql), t: V.add(Q.rot(out[par].q, tl), out[par].t) };
    }
    return out;
  }
  const at = (w, p) => V.add(Qt().rot(w.q, p), w.t);

  // Rotation taking direction a to b, and the plane (a, fa) to (b, fb).
  function frameRot(a, fa, b, fb) {
    const Q = Qt(), Z1 = V.norm(V.sub(fa, V.mul(a, V.dot(fa, a)))), Y1 = V.cross(Z1, a);
    const Z2 = V.norm(V.sub(fb, V.mul(b, V.dot(fb, b)))), Y2 = V.cross(Z2, b);
    return Q.mul(Q.basis(b, Y2, Z2), Q.conj(Q.basis(a, Y1, Z1)));
  }

  // ── IK: analytic two-bone leg with heel/ball roll ──────────────────────────
  function legIK(model, C, W, S) {
    const Q = Qt(), L = model.legs[S], B = model.B, nm = S === 'R' ? ['thR', 'shR', 'ftR', 'toeR'] : ['thL', 'shL', 'ftL', 'toeL'];
    const c = C.feet[S], w = clamp(C.ik[S] == null ? 1 : C.ik[S]);
    const dx = c[0] || 0, dy = c[1] || 0, dz = c[2] || 0, roll = c[3] || 0, yaw = c[4] || 0, toe = c[5], knee = c[6] || 0;
    const hips = W[B.hips], H = at(hips, L.hip);
    const Rf = Q.mul(Q.axis(0, 1, 0, yaw * D2R), Q.axis(1, 0, 0, roll * D2R));
    const piv = roll >= 0 ? L.ball : L.heel, pw = [piv[0] + dx, piv[1] + dy, piv[2] + dz];
    const A = V.add(pw, Q.rot(Rf, V.sub(L.ankle, piv)));
    const l1 = V.len(V.sub(L.knee, L.hip)), l2 = V.len(V.sub(L.ankle, L.knee));
    const d = V.sub(A, H), dn = V.norm(d), D = clamp(V.len(d), Math.abs(l1 - l2) + 1, l1 + l2 - 0.05);
    const fFoot = Q.rot(Q.axis(0, 1, 0, yaw * D2R), [0, 0, 1]), fHip = Q.rot(hips.q, [0, 0, 1]);
    const pole = V.norm(V.add(V.mul(fFoot, .65), V.mul(fHip, .35)));
    let pp = V.norm(V.sub(pole, V.mul(dn, V.dot(pole, dn))));
    if (knee) { const a = knee * D2R * (S === 'R' ? 1 : -1); pp = V.norm(V.add(V.mul(pp, Math.cos(a)), V.mul(V.cross(dn, pp), Math.sin(a)))); }
    const a = Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1));
    const u1 = V.add(V.mul(dn, Math.cos(a)), V.mul(pp, Math.sin(a))), K = V.add(H, V.mul(u1, l1)), u2 = V.norm(V.sub(A, K));
    const q1 = frameRot(V.norm(V.sub(L.knee, L.hip)), [0, 0, 1], u1, pp), q2 = frameRot(V.norm(V.sub(L.ankle, L.knee)), [0, 0, 1], u2, pp);
    const loc = [Q.mul(Q.conj(hips.q), q1), Q.mul(Q.conj(q1), q2), Q.mul(Q.conj(q2), Rf), Q.axis(1, 0, 0, (toe != null ? toe : roll > 0 ? -roll : 0) * D2R)];
    nm.forEach((n, i) => { C.q[n] = w >= 1 ? loc[i] : Q.slerp(C.q[n] || ID, loc[i], w); });
    return { ankle: A, reach: V.len(d) - (l1 + l2) };
  }

  // Head and neck turn toward a target (model space), 30/70, clamped.
  function lookAt(model, C, W, T, w) {
    const Q = Qt(), B = model.B, ch = W[B.chest], o = at(ch, model.pivots[B.neck]);
    const dl = Q.rot(Q.conj(ch.q), V.sub(T, o));
    const yaw = clamp(Math.atan2(dl[0], dl[2]) / D2R, -70, 70), pitch = clamp(-Math.atan2(dl[1], Math.hypot(dl[0], dl[2])) / D2R, -35, 40);
    const cn = C.eul.neck || [0, 0, 0], chd = C.eul.head || [0, 0, 0];
    const dy = (yaw - cn[1] - chd[1]) * w, dp = (pitch - cn[0] - chd[0]) * w;
    C.q.neck = Q.mul(C.q.neck || ID, Q.euler(dp * .3, dy * .3, 0));
    C.q.head = Q.mul(C.q.head || ID, Q.euler(dp * .7, dy * .7, 0));
  }
  // Swing the upper arm so the index fingertip points at a target (model space).
  function aimArm(model, C, S, T, w) {
    const Q = Qt(), B = model.B, ua = S === 'R' ? 'uaR' : 'uaL', W = fk(model, C);
    const sh = at(W[B[ua]], model.pivots[B[ua]]), tip = at(W[B[S === 'R' ? 'ixR' : 'ixL']], model.indexTip[S]);
    const qd = Q.slerp(ID, Q.fromTo(V.norm(V.sub(tip, sh)), V.norm(V.sub(T, sh))), w);
    C.q[ua] = Q.mul(Q.conj(W[B.chest].q), Q.mul(qd, W[B[ua]].q));
  }

  // Composed pose → skinning pose. opt: { look: [x,y,z] model space, aim: { S, T } }.
  // Weights come from the pose's own scalars: look, aim (0..1).
  function solve(model, C, opt = {}) {
    let W = fk(model, C);
    if (opt.look && (C.s.look || 0) > 0) { lookAt(model, C, W, opt.look, clamp(C.s.look)); }
    if (opt.aim && (C.s.aim || 0) > 0) aimArm(model, C, opt.aim.S || 'R', opt.aim.T, clamp(C.s.aim));
    if (C.feet.R || C.feet.L) { W = fk(model, C); if (C.feet.R) legIK(model, C, W, 'R'); if (C.feet.L) legIK(model, C, W, 'L'); }
    return { q: C.q, hips: C.hips };
  }
  // A whole frame: layers → skinning pose (+ the composed scalars, e.g. face).
  function pose(model, layers, opt) { const C = compose(layers); return { sk: solve(model, C, opt), s: C.s, C }; }

  // World point (metres) → model space (card px) for a root at (x, y, z, yaw).
  function toModel(model, root, p) {
    const dx = p[0] - root[0], dy = p[1] - (root[1] || 0), dz = p[2] - root[2], c = Math.cos(-root[3]), s = Math.sin(-root[3]);
    return [(c * dx + s * dz) / model.PX, dy / model.PX, (-s * dx + c * dz) / model.PX];
  }

  // ── springs: follow-through on the head and hands (live views only) ────────
  function springs(names, k = 140, c = 15) {
    const st = {};
    return {
      step(q, dt) {
        const Q = Qt();
        for (const n of names) {
          const tgt = q[n] || ID; let s = st[n];
          if (!s) { st[n] = { q: tgt, v: [0, 0, 0] }; continue; }
          dt = Math.min(dt, 1 / 30);
          let e = Q.mul(Q.conj(s.q), tgt); if (e[3] < 0) e = e.map(x => -x);
          const err = [e[0] * 2, e[1] * 2, e[2] * 2];
          for (let i = 0; i < 3; i++) s.v[i] += (k * err[i] - c * s.v[i]) * dt;
          const ang = Math.hypot(...s.v) * dt;
          if (ang > 1e-6) s.q = Q.norm(Q.mul(s.q, Q.axis(s.v[0] / (ang / dt), s.v[1] / (ang / dt), s.v[2] / (ang / dt), ang)));
          q[n] = s.q;
        }
      },
      reset() { for (const n in st) delete st[n]; },
    };
  }

  // ── footstep planner ───────────────────────────────────────────────────────
  // Plants the feet along a known root path (metres, facing yaw), sampled at 60 Hz so any
  // moment can be evaluated (scrubbing, frozen frames). Gait phase advances with distance
  // (and turning), so stopping plants both feet. Contact R at phase n, L at n + .5.
  // cfg: { stride(v) m per step, duty(v) share of a foot cycle on the ground, lift(v) m,
  //        ahead m (plant ahead of mid-stance, along travel), minRate cycles/s in swing,
  //        stance(u)/swing(u) foot roll in degrees, arc(u) swing height 0..1, turn cycles/rad }
  function steps(model, path, t0, t1, cfg) {
    const PX = model.PX, dt = 1 / 60, N = Math.max(2, Math.ceil((t1 - t0) / dt) + 2);
    const width = { R: model.legs.R.ankle[0] * PX, L: model.legs.L.ankle[0] * PX };
    const S = [];
    for (let i = 0; i < N; i++) { const t = t0 + i * dt, p = path(t); S.push({ t, x: p.x, z: p.z, yaw: p.yaw }); }
    for (let i = 0; i < N; i++) { const a = S[Math.max(0, i - 2)], b = S[Math.min(N - 1, i + 2)]; S[i].v = Math.hypot(b.x - a.x, b.z - a.z) / (b.t - a.t || dt); }
    const off = { R: 0, L: 0.5 }, plants = { R: {}, L: {} };
    const stance0 = side => { const s = S[0], c = Math.cos(s.yaw), n = Math.sin(s.yaw), wx = width[side]; return { x: s.x + c * wx, z: s.z - n * wx, yaw: s.yaw, duty: cfg.duty(0) }; };
    let phi = cfg.phi0 != null ? cfg.phi0 : 0.5 + (cfg.duty(0) - 0.5) / 2;
    const inSwing = (side, ph, duty) => { const r = ph - off[side]; return r - Math.floor(r) >= duty; };
    for (let i = 0; i < N; i++) {
      if (i > 0) {
        const a = S[i - 1], b = S[i], d = Math.hypot(b.x - a.x, b.z - a.z), dy = Math.abs(Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)));
        const duty = cfg.duty(b.v);
        let dp = d / (2 * cfg.stride(b.v)) + dy * (cfg.turn || 0.32);
        if (inSwing('R', phi, duty) || inSwing('L', phi, duty)) dp = Math.max(dp, (cfg.minRate || 1.6) * dt);
        phi += dp;
      }
      S[i].phi = phi;
    }
    const phi0 = S[0].phi;
    // Index of the first sample at or after phase p (or −1 past the end).
    const findPhi = p => { let lo = 0, hi = N - 1; if (S[hi].phi < p) return -1; while (lo < hi) { const m = (lo + hi) >> 1; if (S[m].phi < p) lo = m + 1; else hi = m; } return lo; };
    function plant(side, n) {
      const cache = plants[side]; if (cache[n]) return cache[n];
      const c = n + off[side];
      if (c <= phi0) return (cache[n] = stance0(side)); // already standing there
      const iC = findPhi(c), vC = iC < 0 ? S[N - 1].v : S[iC].v, duty = cfg.duty(vC);
      const iM = findPhi(c + duty / 2);
      let s;
      if (iM >= 0) s = S[iM];
      else { // past the end: extrapolate along the last velocity
        const e = S[N - 1], e0 = S[Math.max(0, N - 6)], dtt = (e.t - e0.t) || dt, vx = (e.x - e0.x) / dtt, vz = (e.z - e0.z) / dtt, rate = Math.max(.2, (e.phi - e0.phi) / dtt);
        const tt = (c + duty / 2 - e.phi) / rate; s = { x: e.x + vx * tt, z: e.z + vz * tt, yaw: e.yaw, v: e.v };
      }
      // Travel direction (for "ahead"), facing for the lateral offset.
      const iP = iM >= 0 ? iM : N - 1, a = S[Math.max(0, iP - 3)], b = S[Math.min(N - 1, iP + 3)];
      let mx = b.x - a.x, mz = b.z - a.z; const ml = Math.hypot(mx, mz); if (ml > 1e-4) { mx /= ml; mz /= ml; } else { mx = 0; mz = 0; }
      const ah = typeof cfg.ahead === 'function' ? cfg.ahead(s.v) : (cfg.ahead || 0), cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), wx = width[side];
      return (cache[n] = { x: s.x + cs * wx + mx * ah, z: s.z - sn * wx + mz * ah, yaw: s.yaw, duty, v: s.v });
    }
    // Root position at a gait phase (interpolated; extrapolated past the end).
    function rootAtPhi(p) {
      const i = findPhi(p);
      if (i < 0) { const e = S[N - 1], e0 = S[Math.max(0, N - 6)], dtt = (e.t - e0.t) || dt, rate = Math.max(.2, (e.phi - e0.phi) / dtt), tt = (p - e.phi) / rate; return { x: e.x + (e.x - e0.x) / dtt * tt, z: e.z + (e.z - e0.z) / dtt * tt }; }
      if (i === 0) return { x: S[0].x, z: S[0].z };
      const a = S[i - 1], b = S[i], k = (p - a.phi) / ((b.phi - a.phi) || 1);
      return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k) };
    }
    // The swing is keyed relative to the hips, like a cycle animated in place: from where the
    // foot left the ground (relative to the hips then) to where it lands (relative to the hips then).
    function footAt(side, ph, v, root) {
      const r = ph - off[side], n = Math.floor(r), s = r - n, P = plant(side, n), duty = P.duty;
      if (s < duty) { const u = s / duty; return { x: P.x, y: 0, z: P.z, yaw: P.yaw, roll: cfg.stance(u), planted: true, u }; }
      const N2 = plant(side, n + 1), u = (s - duty) / (1 - duty), e = cfg.swingEase ? cfg.swingEase(u) : u * u * (3 - 2 * u);
      const r0 = rootAtPhi(n + off[side] + duty), r1 = rootAtPhi(n + 1 + off[side]);
      const sx = P.x - r0.x, sz = P.z - r0.z, ex = N2.x - r1.x, ez = N2.z - r1.z;
      const dyaw = Math.atan2(Math.sin(N2.yaw - P.yaw), Math.cos(N2.yaw - P.yaw));
      return { x: root.x + lerp(sx, ex, e), y: cfg.lift(v) * cfg.arc(u), z: root.z + lerp(sz, ez, e), yaw: P.yaw + dyaw * clamp(u * 1.3), roll: cfg.swing(u), planted: false, u };
    }
    return {
      t0, t1, S,
      // At time t: root, phase, world feet.
      at(t) {
        const f = clamp((t - t0) / dt, 0, N - 1.0001), i = Math.floor(f), k = f - i, a = S[i], b = S[i + 1];
        const ph = lerp(a.phi, b.phi, k), v = lerp(a.v, b.v, k), root = { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k) };
        return { phi: ph, v, R: footAt('R', ph, v, root), L: footAt('L', ph, v, root) };
      },
    };
  }
  // World feet → foot controllers (model px, bind-relative) for a root at (x, z, yaw).
  function feetCtl(model, root, feet) {
    const o = {};
    for (const S of ['R', 'L']) {
      const f = feet[S], p = toModel(model, [root[0], 0, root[1], root[2]], [f.x, f.y, f.z]), L = model.legs[S];
      o[S] = [p[0] - L.ankle[0], p[1], p[2], f.roll, Math.atan2(Math.sin(f.yaw - root[2]), Math.cos(f.yaw - root[2])) / D2R];
    }
    return o;
  }

  // A keyed profile over u ∈ [0, 1]: [[u, value], ...] through an auto-clamped F-curve.
  const prof = pts => { const c = curve(pts.map(([u, v]) => ({ f: u * 100, v })), false, 100); return u => c(clamp(u) * 100); };

  // ── eyes: blinks and eye contact ──
  // A blink: lids close in 60 ms (ease in), hold 30 ms, open over 130 ms (ease out).
  const blinkShape = d => d < 0 ? 0 : d < .06 ? (d / .06) ** 2 : d < .09 ? 1 : d < .22 ? 1 - ease.out((d - .09) / .13) : 0;
  // Every 2.8–6.2 s, now and then a double blink.
  function blinker() {
    let t0 = null, gap = 2.2;
    const f = t => {
      if (t0 == null) t0 = t - 1;
      if (t - t0 > gap) { t0 = t; gap = Math.random() < .16 ? .26 : 2.8 + Math.random() * 3.4; }
      return blinkShape(t - t0);
    };
    f.now = t => { t0 = t; gap = 2.6 + Math.random() * 2; };
    return f;
  }
  // Where the eyes should look (−1..1 of their room) to meet a world point (the camera).
  function eyesTo(model, sk, M, p) {
    const { m4 } = window.PS2, H = m4.mul(M, sk.world[model.B.head]), ey = model.card.base - 170;
    const o = m4.apply(H, [0, ey, 0]), e = m4.apply(H, [0, ey, 26]), xs = m4.apply(H, [10, ey, 0]), ys = m4.apply(H, [0, ey + 10, 0]);
    const n = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const right = n([xs[0] - o[0], xs[1] - o[1], xs[2] - o[2]]), up = n([ys[0] - o[0], ys[1] - o[1], ys[2] - o[2]]), fwd = n([e[0] - o[0], e[1] - o[1], e[2] - o[2]]);
    const d = n([p[0] - e[0], p[1] - e[1], p[2] - e[2]]), f = Math.max(.05, dot(d, fwd));
    return [clamp(Math.atan2(dot(d, right), f) / .5, -1, 1), clamp(Math.atan2(-dot(d, up), f) / .45, -1, 1)];
  }

  // ── the model, built once and shared by the intro and the card ─────────────
  let modelP = null;
  // His card comes from the pack imported on this device (core.js file()); without it there is no model.
  const ready = (src = window.Retro.file('assets/card.png')) => modelP || (modelP = (src ? window.Ish.loadCard(src) : Promise.reject(new Error('Ish pack not imported'))).then(async img => {
    const m = window.Ish.build(img);
    try { if (window.IshFace) m.head = await window.IshFace.bake(m); } catch (e) { console.warn('head bake failed, using the card views', e); }
    return m;
  }));

  // "PS2 after dark" grade shared by every renderer.
  const LOOK = { shadow: [.84, .76, 1.02], rim: [.24, .05, .17], fog: [.16, .07, .22, 0], fogRange: [6, 14] };

  // ── the Home player card ───────────────────────────────────────────────────
  // api: play(name), react(kind), setEnergy(0..5), zoom(on?), turn(), moves(), hide/show, place, destroy.
  const REACT = { level: 'celebrate', water: 'hydrated', prayer: 'nod', mission: 'flex', quest: 'fistPump', questAll: 'celebrate', stack: 'thatsMe', fuel: 'thatsMe' };
  function mountCard(canvas, model, opts = {}) {
    const { m4 } = window.PS2, Cl = window.IshClips;
    const r = window.PS2.createRenderer(canvas, model); r.setLook(LOOK); r.setPost({ on: !/[?&]post=0\b/.test(location.search) });
    const reduced = () => opts.reduced ? opts.reduced() : matchMedia('(prefers-reduced-motion: reduce)').matches;
    const host = canvas.parentElement;
    let yaw = reduced() ? -0.5 : 0.35, spin = 0.32, drag = null, g = null, last = 0, nextAt = performance.now() / 1000 + 3.2, lastName = '';
    let visible = true, onScreen = true, hidden = false, raf = 0, lastDraw = 0, w = 0, hgt = 0, energy = opts.energy || 0, idleFrom = null, idleMix = 1, yawGoal = null, pauseSpin = 0;
    let zoomT = 0, zoomGoal = 0;
    const spr = springs(['neck', 'head', 'hR', 'hL'], 150, 14), blink = blinker();
    const FOV = 24;
    const camAt = z => { const frame = lerp(2.2, 0.62, z), D = frame / (2 * Math.tan(FOV * D2R / 2)), y = lerp(.98, 1.6, z); return { pos: [0, y, D], y }; };
    const cam = () => { const c = camAt(ease.io(zoomT)); return m4.mul(m4.persp(FOV * D2R, w / hgt, .1, 40), m4.lookAt(c.pos, [0, c.y, 0])); };
    // PS2 line count (≤ 448 lines), upscaled smoothly: no more half-size pixel blocks.
    function size() { const b = host.getBoundingClientRect(); [w, hgt] = window.PS2.ps2Size(Math.max(40, b.width), Math.max(60, b.height)); r.size(w, hgt, b.height); }
    const idleOf = e => Cl.IDLE[e] || Cl.IDLE[0];
    function start(name, now, fromTap) {
      const c = Cl.G[name]; if (!c) return;
      const target = c.face == null ? null : Math.round((yaw - c.face) / (2 * Math.PI)) * 2 * Math.PI + c.face;
      g = { name, c, t0: now, yaw0: yaw, target, fired: new Set(), tap: fromTap };
      lastName = name; spr.reset();
    }
    const pick = () => { const L = Cl.AUTO; let n; do n = L[(Math.random() * L.length) | 0]; while (n === lastName && L.length > 1); return n; };
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      const now = ts / 1000, dt = Math.min(.05, now - (last || now)); last = now;
      if (!visible || !onScreen || hidden) return;
      if (now - lastDraw < 1 / 31) return; const fdt = now - (lastDraw || now); lastDraw = now; // ~30 fps for a card
      const rm = reduced();
      zoomT = rm ? zoomGoal : clamp(zoomT + Math.sign(zoomGoal - zoomT) * fdt / .55);
      const base = idleOf(energy).sample(rm ? 0 : now);
      const layers = [{ p: idleFrom ? idleFrom.sample(now) : base }];
      if (idleFrom) { idleMix = clamp(idleMix + fdt / .7); layers.push({ p: base, w: ease.io(idleMix) }); if (idleMix >= 1) idleFrom = null; }
      if (!rm && !drag) {
        if (!g && now >= nextAt && zoomGoal === 0) start(pick(), now);
        if (g) {
          const t = now - g.t0, c = g.c, fade = clamp(Math.min(t / (c.blendIn || .16), (c.dur - t) / (c.blendOut || .28)));
          layers.push({ p: c.sample(t), w: ease.io(fade) });
          if (g.target != null) { const k = clamp(t / .45), back = clamp((t - (c.dur - .4)) / .4); yaw = lerp(g.yaw0, g.target, ease.out(k)); if (back > 0) yaw = g.target + ease.io(back) * .12; }
          if (g.tap) for (const [st, kind] of c.events) if (t >= st && !g.fired.has(st)) { g.fired.add(st); window.Retro && window.Retro.sfx(kind); }
          if (t >= c.dur) { g = null; nextAt = now + 4.5 + Math.random() * 3; }
        } else if (yawGoal != null) { yaw = lerp(yaw, yawGoal, 1 - Math.exp(-fdt * 7)); if (Math.abs(yaw - yawGoal) < .002) yawGoal = null; }
        else if (now > pauseSpin && zoomGoal === 0) yaw += dt * spin;
      }
      const camP = camAt(ease.io(zoomT)).pos, look = toModel(model, [0, 0, 0, yaw], camP);
      // He points at you a little off the lens axis (to his right, lower) so the arm reads in 2D.
      const P = pose(model, layers, { look, aim: { S: 'R', T: [look[0] - .45 / model.PX, look[1] - .12 / model.PX, look[2]] } });
      if (!rm) spr.step(P.sk.q, fdt);
      r.setFace(P.s.face || 0);
      const Mr = window.Ish.rootMatrix(0, 0, 0, yaw), sk = window.Ish.skin(model, P.sk), gz = eyesTo(model, sk, Mr, camP);
      r.setEyes(gz[0] * .85, gz[1] * .7, rm ? 0 : blink(now));
      r.clear();
      r.draw({ vp: cam(), model: Mr, bones: sk.mats });
      r.present();
    }
    // Input: drag to rotate, tap for a move.
    host.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; drag = { x: e.clientX, y0: yaw, id: e.pointerId, moved: false }; host.setPointerCapture(e.pointerId); });
    host.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) drag.moved = true; if (drag.moved) { yaw = drag.y0 + dx * 0.014; g = null; yawGoal = null; pauseSpin = performance.now() / 1000 + 4; } });
    const up = () => { if (!drag) return; const tap = !drag.moved; drag = null; if (tap && !reduced()) { const n = pick(); start(n, performance.now() / 1000, true); window.Retro && window.Retro.sfx(Cl.G[n].events.length ? 'whoosh' : 'tick'); } };
    host.addEventListener('pointerup', up); host.addEventListener('pointercancel', () => { drag = null; });
    const io = new IntersectionObserver(es => { onScreen = es.some(x => x.isIntersecting); }, { threshold: 0.05 }); io.observe(host);
    const vis = () => { visible = document.visibilityState === 'visible'; }; document.addEventListener('visibilitychange', vis);
    const ro = new ResizeObserver(size); ro.observe(host);
    size(); raf = requestAnimationFrame(frame);

    return {
      play(name) { if (!reduced() && Cl.G[name]) { start(name, performance.now() / 1000, true); window.Retro && window.Retro.sfx(Cl.G[name].events.length ? 'whoosh' : 'tick'); } },
      // Each instrument has its own reaction: prayer is a calm nod (no fanfare), the gym check-in
      // a flex, a quest a fist pump (all clear: victory), the stack and fuel "that's me".
      react(kind) { if (reduced()) return; start(REACT[kind] || 'fistPump', performance.now() / 1000, true); },
      setEnergy(e) { e = e | 0; if (e === energy) return; idleFrom = idleOf(energy); idleMix = 0; energy = e; },
      zoom(on) { zoomGoal = on == null ? (zoomGoal ? 0 : 1) : on ? 1 : 0; if (zoomGoal) { g = null; yawGoal = Math.round((yaw - .6) / (2 * Math.PI)) * 2 * Math.PI + .6; } pauseSpin = performance.now() / 1000 + 6; return !!zoomGoal; },
      // Step to the next ¾ / side / front angle (45° turns, eased).
      turn() { const b = yawGoal != null ? yawGoal : yaw, k = Math.round(b / (Math.PI / 4)); yawGoal = (k + 1) * Math.PI / 4; g = null; pauseSpin = performance.now() / 1000 + 6; },
      moves: () => Cl.MOVES.map(k => ({ id: k, label: Cl.G[k].label, input: Cl.G[k].input })),
      hide() { hidden = true; r.clear(); r.present(); canvas.style.visibility = 'hidden'; },
      show({ yaw: y, landing } = {}) { hidden = false; canvas.style.visibility = ''; if (y != null) yaw = y; if (landing) { start('land', performance.now() / 1000); blink.now(performance.now() / 1000 + .18); } else nextAt = performance.now() / 1000 + 3; },
      place() {
        size(); const b = host.getBoundingClientRect(), vp = cam();
        const f = window.PS2.project(vp, [0, 0, 0], b.width, b.height), hd = window.PS2.project(vp, [0, 1.8, 0], b.width, b.height);
        const c = camAt(ease.io(zoomT));
        return { cx: b.left + f[0], feetY: b.top + f[1], headY: b.top + hd[1], rect: [b.left, b.top, b.width, b.height], cam: { pos: c.pos, y: c.y, fov: FOV } };
      },
      destroy() { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', vis); const gl = canvas.getContext('webgl'), lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); },
    };
  }

  window.IshAnim = { FPS, D2R, ease, clamp, lerp, V, curve, prof, clip, merge, add, scale, compose, fk, solve, pose, legIK, toModel, springs, steps, feetCtl, ready, mountCard, LOOK, blinker, blinkShape, eyesTo };
})();
