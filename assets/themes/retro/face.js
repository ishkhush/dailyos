/* Retro mockup: Ish's head, sculpted and painted from Ali's face sheet (v4).

   The PS2 way: an artist modelled the head over a front and a side reference, then projected
   the textures from those same references. When the geometry matches both views, both
   paintings land on the same surface, so no angle shows two noses or a mirrored cheek.

   1. Key the three panels of assets/card-face.png (FRONT, SIDE, SMILE; teal grid out).
   2. Sculpt: for each sheet row, the head is the union of
        - a volume (hair and skull above, jaw below) sized by the front and side silhouettes,
        - the face: a depth field across the row (flat front, steep sides) whose midline is
          the profile (brow, nose bridge and tip, lips, chin), plus a few anatomical details,
        - the ears (small flaps where the side view has them).
      Rays from the row's axis find the outer surface (a 512-angle grid every 2 rows).
   3. Mesh: 40 columns (denser across the face) × 43 rows, replacing the old card head.
      Lower face on the jaw bone; a smile blend shape (aSmile).
   4. Paint a 1024×512 atlas indexed like the shader reads it (angle around the row axis,
      model row): front-facing texels from FRONT, side and back from SIDE (mirrored for his
      left), crossing over at 55–70° behind the cheekbone; SIDE colour-matched to FRONT.
      The smile atlas swaps FRONT for FRONT SMILING.
   5. Eye and mouth regions (atlas space) for gaze, blinks and the open mouth (engine.js).

   Units: sheet px inside (X = front x − FX, Z = side x, y = sheet row); the mesh is in the
   model's old-card px (the pack's local/face-marks.json, made from the mockup's face-marks.js). If assets/face/face.json exists
   (Ali's own photos, local only, with the same fields as IshFaceMarks), it overrides them. */
(function () {
  'use strict';
  const BASE = 670, TAU = Math.PI * 2;
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // ── key a panel: teal grid out, colour bled outward ──
  const isBg = (r, g, b) => (b - r > 6 && g - r > 4) || (Math.max(r, g, b) < 90 && b - r > 3);
  // The yellow jacket collar beside the jaw and neck (front panels only): keyed out, so the
  // skin around it bleeds in and no yellow lands on the under-jaw or the neck.
  const isCollar = (r, g, b) => r > 90 && g > 0.55 * r && r - b > 60 && g - b > 40 && !(r > 150 && g < 0.62 * r);
  function keyPanel(data, W, rect, collar) {
    const [x0, y0, x1, y1] = rect, mask = new Uint8Array(W * (y1 + 2)), inR = new Uint8Array(W * (y1 + 2));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = y * W + x, i = p * 4; inR[p] = 1;
      if (!isBg(data[i], data[i + 1], data[i + 2]) && !(collar && y > 440 && isCollar(data[i], data[i + 1], data[i + 2]))) mask[p] = 1;
    }
    const seen = new Uint8Array(mask.length), stack = new Int32Array(mask.length); let bestC = null;
    for (let p = 0; p < mask.length; p++) {
      if (!mask[p] || seen[p]) continue;
      const comp = []; let top = 0; stack[top++] = p; seen[p] = 1;
      while (top) { const q = stack[--top]; comp.push(q); for (const n of [q - 1, q + 1, q - W, q + W]) if (inR[n] && mask[n] && !seen[n]) { seen[n] = 1; stack[top++] = n; } }
      if (!bestC || comp.length > bestC.length) bestC = comp;
    }
    let keep = new Uint8Array(mask.length); if (bestC) for (const q of bestC) keep[q] = 1;
    for (let p = W; p < mask.length - W; p++) if (inR[p] && !keep[p] && keep[p - 1] && keep[p + 1] && keep[p - W] && keep[p + W]) keep[p] = 1;
    for (let k = 0; k < 2; k++) { const e = keep.slice(); for (let p = W; p < mask.length - W; p++) if (keep[p] && !(keep[p - 1] && keep[p + 1] && keep[p - W] && keep[p + W])) e[p] = 0; keep = e; }
    const out = new Float32Array(mask.length * 3), done = keep.slice();
    for (let p = 0; p < mask.length; p++) if (done[p]) { out[p * 3] = data[p * 4]; out[p * 3 + 1] = data[p * 4 + 1]; out[p * 3 + 2] = data[p * 4 + 2]; }
    let frontier = []; const queued = new Uint8Array(mask.length);
    for (let p = W; p < mask.length - W; p++) if (inR[p] && !done[p] && (done[p - 1] || done[p + 1] || done[p - W] || done[p + W])) { frontier.push(p); queued[p] = 1; }
    for (let pass = 0; pass < 120 && frontier.length; pass++) {
      for (const p of frontier) { let r = 0, g = 0, b = 0, n = 0; for (const q of [p - 1, p + 1, p - W, p + W]) if (done[q]) { r += out[q * 3]; g += out[q * 3 + 1]; b += out[q * 3 + 2]; n++; } out[p * 3] = r / n; out[p * 3 + 1] = g / n; out[p * 3 + 2] = b / n; }
      for (const p of frontier) done[p] = 1;
      const next = []; for (const p of frontier) for (const q of [p - 1, p + 1, p - W, p + W]) if (inR[q] && !done[q] && !queued[q]) { queued[q] = 1; next.push(q); }
      frontier = next;
    }
    const soft = new Float32Array(mask.length);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let n = 0, c = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = (y + dy) * W + x + dx; if (q >= 0 && q < keep.length) { c += keep[q]; n++; } }
      soft[y * W + x] = c / n;
    }
    return { rgb: out, keep, soft, W, rect };
  }
  function cover(K, u, v) {
    const [x0, y0, x1, y1] = K.rect; if (u < x0 || v < y0 || u > x1 - 1 || v > y1 - 1) return 0;
    const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy, W = K.W, s = K.soft;
    return s[iy * W + ix] * (1 - fx) * (1 - fy) + s[iy * W + ix + 1] * fx * (1 - fy) + s[(iy + 1) * W + ix] * (1 - fx) * fy + s[(iy + 1) * W + ix + 1] * fx * fy;
  }
  function sample(K, u, v, o) {
    const [x0, y0, x1, y1] = K.rect; u = clamp(u, x0, x1 - 1); v = clamp(v, y0, y1 - 1);
    const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy, W = K.W, c = K.rgb;
    const a = (iy * W + ix) * 3, b = a + 3, d = a + W * 3, e = d + 3;
    const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wd = (1 - fx) * fy, we = fx * fy;
    o[0] = c[a] * wa + c[b] * wb + c[d] * wd + c[e] * we; o[1] = c[a + 1] * wa + c[b + 1] * wb + c[d + 1] * wd + c[e + 1] * we; o[2] = c[a + 2] * wa + c[b + 2] * wb + c[d + 2] * wd + c[e + 2] * we;
    return o;
  }
  // Mean and spread of skin colour in a box (warm, bright pixels only).
  function skinStats(data, W, box) {
    const s = [0, 0, 0], q = [0, 0, 0]; let n = 0;
    for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) {
      const i = (y * W + x) * 4, R = data[i], G = data[i + 1], B = data[i + 2];
      if (!(R > 110 && R > B + 25 && G > B)) continue;
      s[0] += R; s[1] += G; s[2] += B; q[0] += R * R; q[1] += G * G; q[2] += B * B; n++;
    }
    if (!n) return null;
    const m = s.map(x => x / n); return { m, sd: q.map((x, k) => Math.sqrt(Math.max(1, x / n - m[k] * m[k]))) };
  }

  // ── row parameters ──
  const E1 = 2.2; // front of the head volume (squarer); the back is an ellipse
  function rows(M) {
    const R = M.ROWS.map(r => ({ y: r[0], cx: r[1], hw: r[2], zf: r[3], zb: r[4], fw: r[5] || 0, zm: r[6] != null ? r[6] : r[3], ze: r[7] != null ? r[7] : null, p: r[8] || 2, ear: r[9] || 0, hb: r[10] || r[2] }));
    const NOSE = M.NOSE, B = M.BUMPS;
    const nodeAt = (list, y) => { if (y <= list[0][0]) return list[0][1]; for (let i = 1; i < list.length; i++) if (y <= list[i][0]) return lerp(list[i - 1][1], list[i][1], (y - list[i - 1][0]) / (list[i][0] - list[i - 1][0])); return list[list.length - 1][1]; };
    return function at(y) {
      let i = 1; while (i < R.length - 1 && R[i].y < y) i++;
      const a = R[i - 1], b = R[i], t = clamp((y - a.y) / (b.y - a.y), 0, 1);
      const q = { y };
      for (const k of ['cx', 'hw', 'zf', 'zb', 'fw', 'zm', 'p', 'ear', 'hb']) q[k] = lerp(a[k], b[k], t);
      // Widest point of the volume: around the ears, then the jaw's ramus, then mid-chin.
      const zw = y < 430 ? 482 : y <= 462 ? lerp(482, 505, (y - 430) / 32) : clamp((q.zb + q.zf) / 2 - 6, q.zb + 3, q.zf - 3);
      q.zw = Math.max(zw, q.zb + 4);
      q.ze = lerp(a.ze != null ? a.ze : q.zw, b.ze != null ? b.ze : q.zw, t);
      q.Rb = Math.max(4, q.zw - q.zb);
      if (q.fw < 1) q.Rf = Math.max(4, q.zf - q.zw);
      else if (q.hw > q.fw * 1.05) {
        const k = Math.pow(1 - Math.pow(q.fw / q.hw, E1), 1 / E1);
        q.Rf = clamp((q.ze - 3 - q.zw) / Math.max(.05, k), 4, Math.max(4, (q.zm - q.zw) * 0.92));
      } else q.Rf = Math.max(4, q.ze - q.zw + 2);
      // Nose: the profile above the face plane, as wide as the nose on that row.
      q.nz = y > 358 && y < 434 ? Math.max(0, q.zf - q.zm) : 0;
      q.ns = nodeAt(NOSE, y);
      q.bumps = B.map(([bx, by, dz, sx, sy]) => [bx, dz * Math.exp(-(((y - by) / sy) ** 2)), sx]).filter(b => Math.abs(b[1]) > 0.05);
      return q;
    };
  }
  function zFace(X, q) {
    const ax = Math.abs(X), u = Math.min(1, ax / q.fw);
    let z = q.zm - (q.zm - q.ze) * Math.pow(u, q.p);
    if (q.nz > 0) z += q.nz * Math.exp(-((X / q.ns) ** 2));
    for (const [bx, dz, sx] of q.bumps) z += dz * Math.exp(-(((ax - bx) / sx) ** 2));
    return z;
  }
  function inside(X, Z, q, EAR, NECK) {
    const ax = Math.abs(X - q.cx); // the volume (behind the ears the hair has its own width)
    if (Z >= q.zw) { const x = ax / q.hw, dz = (Z - q.zw) / q.Rf; if (x <= 1 && dz <= 1 && Math.pow(x, E1) + Math.pow(dz, E1) <= 1) return true; }
    else { const x = ax / q.hb, dz = (q.zw - Z) / q.Rb; if (x * x + dz * dz <= 1) return true; }
    if (q.fw >= 1 && Math.abs(X) <= q.fw && Z >= q.zw - 2 && Z <= zFace(X, q)) return true; // the face
    if (NECK && q.y >= NECK.y0) { const dx = X / NECK.rx, dz = (Z - NECK.cz) / NECK.rz; if (dx * dx + dz * dz <= 1) return true; } // the neck
    if (q.ear > 0.5) { // the ears: a flat oval standing out from the skull
      const base = q.fw >= 1 ? Math.min(q.fw, q.hw) : q.hw, ex0 = base - 6, ex1 = base + q.ear, ecx = (ex0 + ex1) / 2, erx = (ex1 - ex0) / 2;
      const erz = (EAR.z1 - EAR.z0) / 2 * (0.5 + 0.5 * Math.min(1, q.ear / 16)); // rounder at the top and lobe
      const dx = (Math.abs(X) - ecx) / erx, dz = (Z - (EAR.z0 + EAR.z1) / 2 - 2) / erz;
      if (dx * dx + dz * dz <= 1) return true;
    }
    return false;
  }

  // ── mesh layout ──
  const MESH_Y = [236, 240, 246, 254, 262, 271, 281, 291, 301, 311, 321, 331, 340, 348, 355, 361, 366, 371, 376, 382, 388, 394, 400, 406, 412, 417, 422, 426, 430, 435, 440, 445, 449, 453, 457, 461, 465, 470, 476, 482, 488, 493, 498, 502, 508, 516, 526, 537, 548];
  const NCOL = 40;
  const colTheta = j => { const t = -1 + 2 * j / NCOL, a = 0.45; return Math.PI * t * (a + (1 - a) * Math.abs(t)); };
  const AY0 = 232, AY1 = 550, AW = 1024, AH = 512;

  function sculpt(M) {
    const at = rows(M), EAR = M.EAR, NECK = M.NECK;
    // Row axes at the mesh rows (the shader reads angles around these), linear in between.
    // Under the jaw the axis moves back into the neck, so rays reach both the chin and the nape.
    const axes = MESH_Y.map(y => { const q = at(y), z = (q.zf + q.zb) / 2; return [q.fw >= 1 || y > 498 ? 0 : q.cx, NECK && y > 462 ? lerp(Math.min(z, 520), NECK.cz + 20, ss(462, 506, y)) : z]; });
    const axisAt = y => {
      if (y <= MESH_Y[0]) return axes[0];
      for (let i = 1; i < MESH_Y.length; i++) if (y <= MESH_Y[i]) { const t = (y - MESH_Y[i - 1]) / (MESH_Y[i] - MESH_Y[i - 1]); return [lerp(axes[i - 1][0], axes[i][0], t), lerp(axes[i - 1][1], axes[i][1], t)]; }
      return axes[axes.length - 1];
    };
    // Ray grid: r(θ, y) from the row axis to the outer surface (outermost hit, then bisection).
    const GY0 = MESH_Y[0], GY1 = MESH_Y[MESH_Y.length - 1], GDY = 2, NR = Math.round((GY1 - GY0) / GDY) + 1, NT = 512;
    const R = new Float32Array(NR * NT);
    for (let j = 0; j < NR; j++) {
      const y = GY0 + j * GDY, q = at(y), [cx, cz] = axisAt(y);
      const nk = NECK && y >= NECK.y0, bx = Math.max(q.hw + q.ear, q.hb, nk ? NECK.rx : 0) + Math.abs(q.cx) + 4;
      const zLo = Math.min(q.zb, nk ? NECK.cz - NECK.rz : 1e9) - 4, zHi = Math.max(q.zf, q.zm + q.nz, nk ? NECK.cz + NECK.rz : 0) + 4;
      for (let i = 0; i < NT; i++) {
        const th = i / NT * TAU - Math.PI, dx = Math.sin(th), dz = Math.cos(th);
        let t = 1e9;
        if (Math.abs(dx) > 1e-6) t = Math.min(t, ((dx > 0 ? bx : -bx) - cx) / dx);
        if (Math.abs(dz) > 1e-6) t = Math.min(t, ((dz > 0 ? zHi : zLo) - cz) / dz);
        t = Math.max(1, t);
        let hit = false;
        for (; t > 0; t -= 2) if (inside(cx + dx * t, cz + dz * t, q, EAR, NECK)) { hit = true; break; }
        if (!hit) { R[j * NT + i] = 0.5; continue; }
        let lo = t, hi = t + 2;
        for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (inside(cx + dx * m, cz + dz * m, q, EAR, NECK)) lo = m; else hi = m; }
        R[j * NT + i] = lo;
      }
    }
    const rAt = (th, y) => {
      const fy = clamp((y - GY0) / GDY, 0, NR - 1.001), j = Math.floor(fy), ty = fy - j;
      let fi = ((th + Math.PI) / TAU * NT) % NT; if (fi < 0) fi += NT;
      const i = Math.floor(fi), ti = fi - i, i2 = (i + 1) % NT;
      const a = R[j * NT + i] * (1 - ti) + R[j * NT + i2] * ti, b = R[(j + 1) * NT + i] * (1 - ti) + R[(j + 1) * NT + i2] * ti;
      return a + (b - a) * ty;
    };
    const point = (th, y) => { const r = rAt(th, y), [cx, cz] = axisAt(y); return [cx + r * Math.sin(th), y, cz + r * Math.cos(th)]; };
    const normal = (th, y, soft) => {
      const d = soft ? 0.035 : 0.012, e = soft ? 3.5 : 1.5;
      const a = point(th - d, y), b = point(th + d, y), c = point(th, y - e), f = point(th, y + e);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [f[0] - c[0], f[1] - c[1], f[2] - c[2]];
      let n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
      const P = point(th, y), [cx, cz] = axisAt(y);
      if (n[0] * (P[0] - cx) + n[2] * (P[2] - cz) < 0) n = n.map(x => -x);
      const l = Math.hypot(n[0], n[1], n[2]) || 1; return [n[0] / l, n[1] / l, n[2] / l];
    };
    return { at, axisAt, point, normal, rAt };
  }

  // ── mesh → model (old-card px) ──
  function buildMesh(S, M, model) {
    const K = M.K, B = model.B;
    const toModel = P => [P[0] * K, BASE - (170 + (P[1] - M.EY) * K), (P[2] - M.SZ) * K];
    const pos = [], nrm = [], bone = [], w = [], axis = [], smile = [], idx = [];
    const push = (P, N, y, sk) => {
      pos.push(...toModel(P)); nrm.push(N[0], -N[1], N[2]); // sheet y runs down, model y up
      const [cx, cz] = S.axisAt(y); axis.push(...toModel([cx, y, cz]));
      // The lower face rides the jaw: below the lip line, the front of the head.
      const q = S.at(y), wj = ss(449, 460, y) * ss(q.zf - 60, q.zf - 25, P[2]) * (1 - ss(496, 506, y)), wn = ss(486, 524, y);
      if (wn > wj) { bone.push(B.head, B.neck); w.push(wn); } else { bone.push(B.head, B.jaw); w.push(wj); }
      let d0 = 0, d1 = 0, d2 = 0;
      for (const [sx, sy, dx, dy, dz, sg] of M.SMILE) {
        const g = Math.exp(-(((Math.abs(P[0]) - sx) ** 2 + (P[1] - sy) ** 2) / (sg * sg)));
        d0 += Math.sign(P[0]) * dx * g; d1 += dy * g; d2 += dz * g;
      }
      smile.push(d0 * sk, d1 * sk, d2 * sk);
    };
    for (const y of MESH_Y) for (let c = 0; c < NCOL; c++) { const th = colTheta(c); push(S.point(th, y), S.normal(th, y), y, 1); }
    for (let r = 0; r < MESH_Y.length - 1; r++) for (let c = 0; c < NCOL; c++) {
      const a = r * NCOL + c, b = r * NCOL + (c + 1) % NCOL, d = a + NCOL, e = b + NCOL;
      idx.push(a, d, b, b, d, e);
    }
    const cap = (row, dy, up) => { // the crown and under the chin
      const y = MESH_Y[row], [cx, cz] = S.axisAt(y), ci = pos.length / 3;
      push([cx, y + dy, cz], [0, up ? -1 : 1, 0], y, 0);
      for (let c = 0; c < NCOL; c++) { const a = row * NCOL + c, b = row * NCOL + (c + 1) % NCOL; if (up) idx.push(ci, a, b); else idx.push(ci, b, a); }
    };
    cap(0, -3, true); cap(MESH_Y.length - 1, 2, false);
    return { pos, nrm, bone, w, axis, smile, idx };
  }

  // Swap the old card head for the sculpted one: its triangles go, the new mesh is appended.
  function install(model, mesh) {
    const KD = model.kind, I = model.idx, kept = [];
    const [na, nb] = model.neckVerts || [0, 0], old = i => KD[i] > 2.5 || (i >= na && i < nb);
    for (let t = 0; t < I.length; t += 3) if (!(old(I[t]) && old(I[t + 1]) && old(I[t + 2]))) kept.push(I[t], I[t + 1], I[t + 2]);
    const n0 = model.pos.length / 3, nv = mesh.pos.length / 3;
    const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a, 0); o.set(b, a.length); return o; };
    model.pos = cat(model.pos, mesh.pos); model.nrm = cat(model.nrm, mesh.nrm); model.axis = cat(model.axis, mesh.axis);
    model.bone = cat(model.bone, mesh.bone); model.w = cat(model.w, mesh.w);
    model.kind = cat(model.kind, new Array(nv).fill(3));
    const sm = new Float32Array((n0 + nv) * 3); sm.set(mesh.smile, n0 * 3); model.smile = sm;
    const idx = new Uint16Array(kept.length + mesh.idx.length); idx.set(kept, 0); idx.set(mesh.idx.map(i => i + n0), kept.length);
    model.idx = idx; model.verts = n0 + nv; model.tris = idx.length / 3; model.headTris = mesh.idx.length / 3;
  }

  // ── paint ──
  // The old card's back view (keyed, in model.atlas): the back of the head as Ali approved it.
  function sampleBack(model, xm, row, o) {
    const A = model.atlas, C = model.card, u = clamp(C.back.cx - xm, 0, A.W - 2), v = clamp(row, 0, A.H - 2);
    const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy, d = A.rgba, W = A.W;
    for (let k = 0; k < 3; k++) {
      const a = d[(iy * W + ix) * 4 + k], b = d[(iy * W + ix + 1) * 4 + k], c = d[((iy + 1) * W + ix) * 4 + k], e = d[((iy + 1) * W + ix + 1) * 4 + k];
      o[k] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + e * fx) * fy;
    }
    return o;
  }
  function paint(S, M, panels, gain, match, model, rec) {
    const { F, Sd, Sm } = panels, A0 = new Uint8Array(AW * AH * 4), A1 = new Uint8Array(AW * AH * 4);
    const fc = [0, 0, 0], mc = [0, 0, 0], sc = [0, 0, 0], bc = [0, 0, 0];
    const Ylast = MESH_Y[MESH_Y.length - 1];
    // The sheet lights the neck under the chin as brightly as the face, so in 3D it read as a pale
    // pink ring. Each column keeps the jaw skin just above the chin (rows 478–492) and the neck
    // below the chin takes that colour in the chin's shadow (front and sides; the nape keeps its own).
    const ref = [new Float32Array(AW * 3), new Float32Array(AW * 3)], refN = new Uint16Array(AW), SHADE = [.7, .64, .64];
    for (let j = 0; j < AH; j++) {
      const y = AY0 + (j + 0.5) / AH * (AY1 - AY0), yc = clamp(y, MESH_Y[0], Ylast), q = S.at(yc);
      for (let i = 0; i < AW; i++) {
        const th = (i + 0.5) / AW * TAU - Math.PI, P = S.point(th, yc), N = S.normal(th, yc, true); // soft normals: no seams along creases
        const a = Math.atan2(Math.abs(N[0]), N[2]) * 180 / Math.PI; // 0 front … 90 side … 180 back
        // Cross over behind the cheekbone; across the middle of the face the front wins longer;
        // on the crown (normals up) the two paintings meet over a wider band, so no seam.
        const centre = q.fw >= 1 ? 1 - ss(0.6, 0.85, Math.abs(P[0]) / q.fw) : 0, up = ss(0.45, 0.9, -N[1]);
        const lo = lerp(lerp(46, 72, centre), 30, up), hi = lerp(lerp(62, 88, centre), 100, up), wA = 1 - ss(lo, hi, a);
        const fu = M.FX + P[0], wF = wA * ss(0.15, 0.75, cover(F, fu, y)), wM = wA * ss(0.15, 0.75, cover(Sm, fu + M.SMILE_DX, y));
        sample(F, fu, y, fc); sample(Sm, fu + M.SMILE_DX, y, mc); sample(Sd, P[2], y, sc);
        if (match) for (let k = 0; k < 3; k++) sc[k] = (sc[k] - match.s.m[k]) * (match.f.sd[k] / match.s.sd[k]) + match.f.m[k];
        // Behind the ears the side view only has the hair's edge: the old back view takes over.
        const wB = model ? ss(100, 128, a) * (1 - ss(444, 456, y)) : 0;
        if (wB > 0) { sampleBack(model, P[0] * M.K, 170 + (y - M.EY) * M.K, bc); for (let k = 0; k < 3; k++) sc[k] += (bc[k] - sc[k]) * wB; }
        // Under the hair at the back (faces down, behind the ears): hair in shadow, not neck skin.
        const under = y > 452 && y < 476 && P[2] < 470 ? ss(0.35, 0.75, N[1]) : 0;
        const o = (j * AW + i) * 4, jaw = y >= 478 && y < 492, neck = y > 496 && refN[i] ? ss(496, 512, y) * (1 - ss(100, 125, a)) : 0;
        // The underside of the chin and jaw faces down: in the chin's own shadow, not lit like the photo.
        // (Round 8c: it fades in over rows 460–472; a hard start at row 466 left a lit line across his chin.)
        const dn = ss(460, 472, y) * ss(.2, .65, N[1]) * (1 - ss(100, 125, a)) * (1 - neck);
        // Around the mouth, keep where each texel reads FRONT and how much (for the mouth shapes).
        if (rec && j >= rec.j0 && j < rec.j1 && i >= rec.i0 && i < rec.i1) { const r = (j - rec.j0) * rec.w + i - rec.i0; rec.fu[r] = fu; rec.y[r] = y; rec.k[r] = wF * (1 - .33 * dn); }
        for (let k = 0; k < 3; k++) {
          const sh = [22, 18, 22][k];
          let c = (sc[k] + (fc[k] - sc[k]) * wF) * gain[k], d = (sc[k] + (mc[k] - sc[k]) * wM) * gain[k];
          if (jaw) { ref[0][i * 3 + k] += c; ref[1][i * 3 + k] += d; }
          if (dn) { c *= lerp(1, SHADE[k], dn); d *= lerp(1, SHADE[k], dn); }
          if (neck) { // shadow colour, with a fifth of the painted detail kept
            c = lerp(c, lerp(ref[0][i * 3 + k] / refN[i] * SHADE[k], c * SHADE[k], .2), neck);
            d = lerp(d, lerp(ref[1][i * 3 + k] / refN[i] * SHADE[k], d * SHADE[k], .2), neck);
          }
          A0[o + k] = clamp(c + (sh - c) * under, 0, 255); A1[o + k] = clamp(d + (sh - d) * under, 0, 255);
        }
        if (jaw) refN[i]++;
        A0[o + 3] = A1[o + 3] = 255;
      }
    }
    // The painted jaw contour meets the keyed collar edge in a row of stitch-like dots: a 5×5
    // median (by luminance) over the jaw band removes them and keeps the jaw line itself.
    const jA = Math.floor((464 - AY0) / (AY1 - AY0) * AH), jB = Math.ceil((506 - AY0) / (AY1 - AY0) * AH);
    for (const out of [A0, A1]) {
      const src = out.slice(), L = new Uint16Array(AW * AH), qs = new Int32Array(25), ls = new Uint16Array(25);
      for (let p = 0, q = 0; p < L.length; p++, q += 4) L[p] = src[q] * 3 + src[q + 1] * 6 + src[q + 2];
      for (let j = Math.max(2, jA); j < Math.min(AH - 2, jB); j++) for (let i = 0; i < AW; i++) {
        let n = 0;
        for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { // insertion sort by luminance
          const p = (j + dj) * AW + ((i + di + AW) % AW), l = L[p]; let k = n++;
          while (k > 0 && ls[k - 1] > l) { ls[k] = ls[k - 1]; qs[k] = qs[k - 1]; k--; }
          ls[k] = l; qs[k] = p;
        }
        const m = qs[12] * 4, o = (j * AW + i) * 4; out[o] = src[m]; out[o + 1] = src[m + 1]; out[o + 2] = src[m + 2];
      }
    }
    return [A0, A1];
  }

  // Atlas coordinates [u, t] of the surface point at front x (relative to FX) on sheet row y.
  function atlasOf(S, X, y) {
    let best = null;
    for (let i = -200; i <= 200; i++) { const th = i / 200 * 1.4, P = S.point(th, y), d = Math.abs(P[0] - X); if (!best || d < best.d) best = { d, th }; }
    return [best.th / TAU + 0.5, (y - AY0) / (AY1 - AY0)];
  }

  // Pack files only (his face sheet and mouths are never on the site): no file → reject, no request.
  function loadImg(src) { return new Promise((res, rej) => { const u = window.Retro.file(src); if (!u) { rej(new Error('not in the pack: ' + src)); return; } const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = u; }); }
  async function marks() {
    const base = window.Retro.json('local/face-marks.json'); // measured from his face sheet: pack only, never on the site
    if (!base) throw new Error('no face measurements in the pack');
    const M = Object.assign({}, base);
    const cfg = window.Retro.json('assets/face/face.json'); // optional, from the pack
    if (cfg && cfg.src) Object.assign(M, cfg);
    return M;
  }

  // ── mouth shapes (round 8, step 8) ──
  // Ali's mouth shapes (made by him in ChatGPT, lined up and cut out by dev/mouths.py) live only on
  // his Mac: local/mouths.json + local/mouths.png (git-ignored). Without them the head keeps its
  // painted mouth and the shader's jaw shadow. Only used with the face sheet they were cut from.
  async function mouthSheet(M) {
    try {
      const info = window.Retro.json('local/mouths.json'); if (!info || info.app !== 'retro-mouths' || info.src !== M.src || !info.have.some(Boolean)) return null;
      const im = await loadImg('local/mouths.png'), cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      return { info, data: g.getImageData(0, 0, cv.width, cv.height).data, W: cv.width };
    } catch (e) { return null; }
  }
  // The atlas texels the tile rect lands on (whole texels, so the tiles line up with the atlas grid).
  function mouthBox(S, M, info) {
    const [x0, y0, x1, y1] = info.rect; let u0 = 1, u1 = 0;
    for (let y = y0; y <= y1; y += 4) for (const x of [x0, x1]) { const u = atlasOf(S, x - M.FX, y)[0]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
    const i0 = Math.floor(u0 * AW) - 2, i1 = Math.ceil(u1 * AW) + 2;
    const j0 = Math.max(0, Math.floor((y0 - AY0) / (AY1 - AY0) * AH) - 2), j1 = Math.min(AH, Math.ceil((y1 - AY0) / (AY1 - AY0) * AH) + 2);
    const w = i1 - i0, n = w * (j1 - j0);
    return { i0, i1, j0, j1, w, fu: new Float32Array(n), y: new Float32Array(n), k: new Float32Array(n) };
  }
  // One atlas-space tile per shape: the painted head plus (shape − FRONT) where the texel reads FRONT,
  // so outside the cut-out each tile equals the head exactly. info.cols columns, same texel grid as the atlas.
  function mouthTiles(mo, rec, F, gain, base) {
    const { info, data, W } = mo, C = info.cols || 3, N = info.shapes.length, R = Math.ceil(N / C), bw = rec.w, bh = rec.j1 - rec.j0, TW = bw * C, TH = bh * R;
    const out = new Uint8Array(TW * TH * 4), c = [0, 0, 0], p = [0, 0, 0, 0], [rx0, ry0] = info.rect, sc = info.scale, [tw, th] = info.tile;
    // Premultiplied bilinear read of the sheet inside tile s (pixel centres; sheet coord u = pixel u's centre).
    const read = (s, x, y) => {
      const ox = (s % C) * tw, oy = Math.floor(s / C) * th;
      x = clamp(x, 0, tw - 1.001); y = clamp(y, 0, th - 1.001);
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy; p[0] = p[1] = p[2] = p[3] = 0;
      for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
        const q = ((oy + iy + dy) * W + ox + ix + dx) * 4, a = data[q + 3] / 255 * w;
        p[0] += data[q] * a; p[1] += data[q + 1] * a; p[2] += data[q + 2] * a; p[3] += a;
      }
      return p;
    };
    for (let s = 0; s < N; s++) {
      const ox = (s % C) * bw, oy = Math.floor(s / C) * bh;
      for (let r = 0; r < bw * bh; r++) {
        const a = r % bw, b = (r / bw) | 0, src = ((rec.j0 + b) * AW + rec.i0 + a) * 4, dst = ((oy + b) * TW + ox + a) * 4;
        let d0 = 0, d1 = 0, d2 = 0;
        if (info.have[s] && rec.k[r] > 0) {
          read(s, (rec.fu[r] + .5 - rx0) * sc - .5, (rec.y[r] + .5 - ry0) * sc - .5);
          if (p[3] > .002) { sample(F, rec.fu[r], rec.y[r], c); const k = rec.k[r]; d0 = (p[0] - p[3] * c[0]) * k * gain[0]; d1 = (p[1] - p[3] * c[1]) * k * gain[1]; d2 = (p[2] - p[3] * c[2]) * k * gain[2]; }
        }
        out[dst] = clamp(base[src] + d0 + .5, 0, 255); out[dst + 1] = clamp(base[src + 1] + d1 + .5, 0, 255); out[dst + 2] = clamp(base[src + 2] + d2 + .5, 0, 255); out[dst + 3] = 255;
      }
    }
    return { rgba: out, W: TW, H: TH, cols: C, box: [rec.i0, rec.j0, bw, bh], shapes: info.shapes.slice(), have: info.have.slice() };
  }

  // The painted head depends only on the pack, so it is kept on this device (boot.js cache/face-bake,
  // cleared when a pack is imported or removed) and only the mesh is rebuilt on the next launches.
  // Bump BAKE_VERSION whenever keying, painting or the mouth tiles change.
  const BAKE_VERSION = 1, BAKE_PATH = 'cache/face-bake';
  const bakeKey = () => { const P = window.RetroPack, DR = window.DailyRetro; return P && P.meta && P.meta.importedAt && DR && DR.cacheGet ? BAKE_VERSION + ':' + P.meta.importedAt : null; };
  async function bake(model) {
    const t0 = performance.now(), M = await marks();
    const key = bakeKey(), hit = key && window.DailyRetro.cacheGet(BAKE_PATH);
    if (hit && hit.key === key && hit.head && hit.head.rgba) {
      install(model, buildMesh(sculpt(M), M, model));
      return Object.assign({}, hit.head, { info: Object.assign({}, hit.head.info, { ms: Math.round(performance.now() - t0), cached: true }) });
    }
    const im = await loadImg(M.src), cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    const data = g.getImageData(0, 0, cv.width, cv.height).data, W = cv.width;
    const panels = { F: keyPanel(data, W, M.rects.front, true), Sd: keyPanel(data, W, M.rects.side), Sm: keyPanel(data, W, M.rects.smile, true) };
    const t1 = performance.now();
    const S = sculpt(M), t2 = performance.now();
    install(model, buildMesh(S, M, model));
    // SIDE matched to FRONT on the cheek; the face pulled a little toward the body's skin.
    const fS = skinStats(data, W, [150, 392, 176, 418]), sS = skinStats(data, W, [540, 392, 580, 418]);
    const match = fS && sS ? { f: fS, s: sS } : null;
    const oldSkin = model.skinFace, gain = oldSkin && fS ? fS.m.map((x, k) => 1 + (oldSkin[k] / x - 1) * 0.35) : [1, 1, 1];
    const mo = await mouthSheet(M), rec = mo && mouthBox(S, M, mo.info);
    const [rgba, smile] = paint(S, M, panels, gain, match, model, rec);
    const mouths = mo && rec ? mouthTiles(mo, rec, panels.F, gain, rgba) : null;
    const t3 = performance.now();
    // Eye openings and the mouth for the shader, in atlas units [u, t, half-width, half-height].
    const fm = M.marks.front, eyeY = (fm.lidTop + fm.lidBot) / 2, eyeH = (fm.lidBot - fm.lidTop) / 2;
    const eye = ([x0, x1]) => { const a = atlasOf(S, x0 - M.FX, eyeY), b = atlasOf(S, x1 - M.FX, eyeY), c = atlasOf(S, (x0 + x1) / 2 - M.FX, eyeY); return [c[0], c[1], Math.abs(b[0] - a[0]) / 2, eyeH / (AY1 - AY0)]; };
    const lidOf = ([x0, x1]) => { const o = [0, 0, 0], c = [0, 0, 0]; let n = 0; for (let x = x0 + 4; x < x1 - 4; x += 2) { sample(panels.F, x, fm.lidTop - 5, c); o[0] += c[0]; o[1] += c[1]; o[2] += c[2]; n++; } return o.map((v, k) => clamp(v / n * gain[k] / 255, 0, 1)); };
    const mm = fm.mouth, ma = atlasOf(S, mm[0] - M.FX, mm[2]), mb = atlasOf(S, mm[1] - M.FX, mm[2]);
    const V = r => 170 + (r - M.EY) * M.K;
    const out = {
      rgba, smile, W: AW, H: AH, v0: V(AY0), v1: V(AY1),
      eyes: [eye(fm.eyeR), eye(fm.eyeL)], lids: [lidOf(fm.eyeR), lidOf(fm.eyeL)],
      mouth: [(ma[0] + mb[0]) / 2, ma[1], Math.abs(mb[0] - ma[0]) / 2, 4 / (AY1 - AY0)],
      mouths,
      info: { mouths: mouths ? mouths.shapes.filter((n, k) => mouths.have[k]).join(' ') : 'none', tris: model.headTris, key: Math.round(t1 - t0), sculpt: Math.round(t2 - t1), paint: Math.round(t3 - t2), ms: Math.round(performance.now() - t0), gain: gain.map(x => +x.toFixed(3)) },
      _S: S, _panels: panels, _M: M,
    };
    if (key) { const { _S, _panels, _M, ...head } = out; window.DailyRetro.cachePut(BAKE_PATH, { key, head }); }
    return out;
  }

  window.IshFace = { bake, MESH_Y, NCOL, AW, AH, AY0, AY1 };
})();
