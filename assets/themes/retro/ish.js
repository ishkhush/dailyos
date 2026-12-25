/* Retro mockup: Ish, a low-poly, rigged PS2-style model built from Ali's character card.
   The card is an orthographic turnaround: FRONT, BACK, LEFT SIDE and RIGHT SIDE share one
   head-top and foot baseline. So the model is lofted from the card's silhouettes (front
   view gives widths, side views give depths) and textured by projecting those same views
   back onto it in the shader (engine.js). No UV unwrap, no model file.
   Units inside the mesh are card pixels; PX converts to metres (he stands 1.8 m).

   v2: head bends at the neck (the face is rigid), a jaw for talking, real shoulders
   (a yoke plus puffer deltoid caps), modeled hands with a pointing index finger, and the
   side-view hands no longer print onto the jeans (the legs read an inpainted copy).

   v3: the head is its own surface kind, textured from a baked head atlas (face.js) instead
   of the four card views, so it can never show two faces. Toe bones for heel-to-toe roll.
   skin() takes quaternions (IK and blending) as well as Euler degrees. */
(function () {
  'use strict';

  // Card geometry, measured from assets/card.png (1344×756). Face rows (front view):
  // hairline 150, eyes 170, nose 188, mouth 195, chin 211; neck 211–228 inside the collar.
  const CARD = {
    w: 1344, h: 756, base: 670, top: 122, y0: 96, y1: 674,
    front: { cx: 190, x0: 58, x1: 322 }, back: { cx: 487, x0: 356, x1: 618 },
    left: { cx: 727, x0: 656, x1: 794 }, right: { cx: 901, x0: 834, x1: 970 },
    mouth: 195, chin: 211,
  };
  const PX = 1.8 / (CARD.base - CARD.top);
  const Y = v => CARD.base - v; // card row → model height (px)
  const RECTS = [CARD.front, CARD.back, CARD.left, CARD.right];
  const lerp = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // Surface kinds the shader understands: body parts read the hand-free copy of the side
  // views, limbs and head read the card as painted, skin parts are flat-shaded skin.
  const KIND = { body: 0, limb: 1, skin: 2, head: 3 };

  // ── 1. Key out the green model-viewer grid ────────────────────────────────
  const isBg = (r, g, b) => g > r + 6 && g >= b - 2 && g - Math.min(r, b) > 0.16 * g;

  function bleed(out, done, inR, W, H, passes) {
    const queued = new Uint8Array(W * H);
    let frontier = [];
    for (let p = W; p < W * H - W; p++) if (inR[p] && !done[p] && (done[p - 1] || done[p + 1] || done[p - W] || done[p + W])) { frontier.push(p); queued[p] = 1; }
    for (let pass = 0; pass < passes && frontier.length; pass++) {
      for (const p of frontier) {
        let r = 0, gg = 0, b = 0, n = 0;
        // Vertical neighbours count double: denim folds and jacket quilting run up and down.
        for (const [q, k] of [[p - 1, 1], [p + 1, 1], [p - W, 2], [p + W, 2]]) if (done[q]) { r += out[q * 4] * k; gg += out[q * 4 + 1] * k; b += out[q * 4 + 2] * k; n += k; }
        out[p * 4] = r / n; out[p * 4 + 1] = gg / n; out[p * 4 + 2] = b / n;
      }
      for (const p of frontier) done[p] = 1;
      const next = [];
      for (const p of frontier) for (const q of [p - 1, p + 1, p - W, p + W]) if (inR[q] && !done[q] && !queued[q]) { queued[q] = 1; next.push(q); }
      frontier = next;
    }
  }

  function key(img) {
    const W = CARD.w, H = CARD.h, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const src = g.getImageData(0, 0, W, H).data;
    const mask = new Uint8Array(W * H), inR = new Uint8Array(W * H);
    for (const r of RECTS) for (let y = CARD.y0; y < CARD.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
      const p = y * W + x, i = p * 4; inR[p] = 1;
      if (!isBg(src[i], src[i + 1], src[i + 2])) mask[p] = 1;
    }
    // Keep only real figure parts (drop grid glints): connected islands of 300+ px.
    const seen = new Uint8Array(W * H), stack = new Int32Array(W * H);
    for (let p = 0; p < W * H; p++) {
      if (!mask[p] || seen[p]) continue;
      const comp = []; let top = 0; stack[top++] = p; seen[p] = 1;
      while (top) {
        const q = stack[--top]; comp.push(q);
        for (const n of [q - 1, q + 1, q - W, q + W]) if (inR[n] && mask[n] && !seen[n]) { seen[n] = 1; stack[top++] = n; }
      }
      if (comp.length < 300) for (const q of comp) mask[q] = 0;
    }
    // Fill pinholes.
    for (let p = W; p < W * H - W; p++) if (inR[p] && !mask[p] && mask[p - 1] && mask[p + 1] && mask[p - W] && mask[p + W]) mask[p] = 1;

    // Colour: copy the figure, neutralize green spill, alpha = silhouette.
    const out = new Uint8Array(W * H * 4);
    for (let p = 0; p < W * H; p++) {
      if (!mask[p]) continue;
      const i = p * 4, r = src[i], b = src[i + 2]; let gg = src[i + 1];
      const m = Math.max(r, b); if (gg > m) gg = m;
      out[i] = r; out[i + 1] = gg; out[i + 2] = b; out[i + 3] = 255;
    }

    // In the side views, below the jacket hem, the near arm (cuff + hand) hangs over the
    // jeans. Mark those texels as the arm's (skin or yellow over dark denim), grow 2 px.
    const armOwn = new Uint8Array(W * H);
    for (const r of [CARD.left, CARD.right]) for (let y = 399; y <= 468; y++) for (let x = r.x0; x <= r.x1; x++) {
      const p = y * W + x, i = p * 4;
      if (mask[p] && src[i] > 70 && src[i] > src[i + 2] + 14) armOwn[p] = 1;
    }
    for (let k = 0; k < 3; k++) {
      const grow = [];
      for (const r of [CARD.left, CARD.right]) for (let y = 397; y <= 470; y++) for (let x = r.x0; x <= r.x1; x++) {
        const p = y * W + x; if (!armOwn[p] && mask[p] && (armOwn[p - 1] || armOwn[p + 1] || armOwn[p - W] || armOwn[p + W])) grow.push(p);
      }
      for (const p of grow) armOwn[p] = 1;
    }

    // Body copy: the same pixels with the arm-owned ones repainted from the denim BELOW them.
    // Filling from above would drag the yellow hem down onto the jeans. Round 8: a mirror of the
    // denim under the hand (reflected about its lower edge, 3 px down past the tint), so folds and
    // the outseam carry on up the thigh; a one-pixel smear left a flat block that ended in a line
    // at mid-thigh ("his thighs look cut in half"). The seam is softened over 6 rows.
    const body = out.slice(), denim = (y, x) => y < CARD.y1 && mask[y * W + x] && !armOwn[y * W + x];
    for (const r of [CARD.left, CARD.right]) for (let x = r.x0; x <= r.x1; x++) for (let y = 397; y <= 470; y++) {
      if (!armOwn[y * W + x]) continue;
      let q = y; while (q < CARD.y1 - 1 && (armOwn[q * W + x] || !mask[q * W + x])) q++; // first denim below the hand
      if (!denim(q, x)) { y = q; continue; }
      for (let yy = y; yy < q; yy++) {
        const p = yy * W + x; if (!armOwn[p]) continue;
        let s2 = Math.min(CARD.y1 - 1, 2 * q + 2 - yy); while (s2 > q && !denim(s2, x)) s2--;
        if (denim(s2, x)) for (let k = 0; k < 3; k++) body[p * 4 + k] = out[(s2 * W + x) * 4 + k];
      }
      const col = []; for (let yy = q - 5; yy <= q + 2; yy++) col.push([0, 1, 2].map(k => body[(yy * W + x) * 4 + k]));
      for (let yy = q - 4; yy <= q + 1; yy++) {
        if (!mask[yy * W + x]) continue; const i = yy - (q - 5);
        for (let k = 0; k < 3; k++) body[(yy * W + x) * 4 + k] = (col[i - 1][k] + 2 * col[i][k] + col[i + 1][k]) / 4;
      }
      y = q;
    }

    // Round 8: the front and back views too. His hands hang right beside his thighs there, so the
    // colour bled round the jeans' edge was skin above the fists and denim below: seen from the
    // side, a line across the thigh. The body copy drops the hands (skin-coloured, out at the
    // sides, hand rows only) and bleeds the jeans and jacket into their place instead.
    const haveB = mask.slice();
    for (const r of [CARD.front, CARD.back]) {
      const hand = new Uint8Array(W * H), side = x => Math.abs(x - r.cx) > 70;
      for (let y = 395; y <= 492; y++) for (let x = r.x0; x <= r.x1; x++) {
        const p = y * W + x, i = p * 4;
        if (mask[p] && side(x) && src[i] > 110 && src[i] > src[i + 2] + 25 && src[i + 2] > .4 * src[i]) hand[p] = 1;
      }
      for (let k = 0; k < 2; k++) { const grow = []; for (let y = 394; y <= 493; y++) for (let x = r.x0 + 1; x < r.x1; x++) { const p = y * W + x; if (!hand[p] && mask[p] && side(x) && (hand[p - 1] || hand[p + 1] || hand[p - W] || hand[p + W])) grow.push(p); } for (const p of grow) hand[p] = 1; }
      for (let p = 0; p < W * H; p++) if (hand[p]) { haveB[p] = 0; body[p * 4 + 3] = 0; }
    }

    // Bleed colour 72 px outward (alpha stays 0) so projected samples just outside a
    // silhouette still land on the right colour instead of green or black.
    bleed(out, mask.slice(), inR, W, H, 72);
    bleed(body, haveB, inR, W, H, 72);

    // Mean skin tone of the front-view hands (flat-shaded modeled hands use it).
    let sr = 0, sg = 0, sb = 0, sn = 0;
    for (const [x0, x1] of [[70, 98], [282, 310]]) for (let y = 414; y <= 436; y++) for (let x = x0; x <= x1; x++) {
      const p = y * W + x, i = p * 4; if (!mask[p] || !(src[i] > 120 && src[i] > src[i + 2] + 25)) continue;
      sr += src[i]; sg += src[i + 1]; sb += src[i + 2]; sn++;
    }
    const skinTone = sn ? [sr / sn / 255, sg / sn / 255, sb / sn / 255] : [0.8, 0.62, 0.5];
    // Mean skin of the front-view face (cheeks to chin), 0–255: face.js matches the painted head to it.
    let fr = 0, fg = 0, fb = 0, fn = 0;
    for (let y = 176; y <= 200; y++) for (let x = 172; x <= 208; x++) {
      const i = (y * W + x) * 4; if (!(src[i] > 120 && src[i] > src[i + 2] + 25 && src[i + 1] > src[i + 2])) continue;
      fr += src[i]; fg += src[i + 1]; fb += src[i + 2]; fn++;
    }
    const skinFace = fn ? [fr / fn, fg / fn, fb / fn] : null;
    return { mask, rgba: out, body, armOwn, W, H, skinTone, skinFace };
  }

  // ── 2. Measure silhouettes ────────────────────────────────────────────────
  function measurer(mask) {
    const W = CARD.w;
    const runs = (v, r) => {
      const out = []; let s = -1, last = -9;
      v = Math.round(v);
      for (let x = r.x0; x <= r.x1; x++) if (mask[v * W + x]) { if (s < 0 || x - last > 3) { if (s >= 0) out.push([s, last]); s = x; } last = x; }
      if (s >= 0) out.push([s, last]);
      return out.filter(q => q[1] - q[0] >= 2);
    };
    // Front runs in model x (px): his left is +x.
    const fx = v => runs(v, CARD.front).map(([a, b]) => [a - CARD.front.cx, b - CARD.front.cx]);
    // Depth [zFront, zBack] from both side views, averaged. Front faces +z.
    const depth = v => {
      const a = runs(v, CARD.left), b = runs(v, CARD.right), z = [];
      if (a.length) z.push([CARD.left.cx - a[0][0], CARD.left.cx - a[a.length - 1][1]]);
      if (b.length) z.push([b[b.length - 1][1] - CARD.right.cx, b[0][0] - CARD.right.cx]);
      if (!z.length) return null;
      return [z.reduce((s, q) => s + q[0], 0) / z.length, z.reduce((s, q) => s + q[1], 0) / z.length];
    };
    // Average a measurement over nearby rows to calm the painted edges.
    const smooth = (f, v, n = 2) => {
      let acc = null, c = 0;
      for (let d = -n; d <= n; d++) { const r = f(v + d); if (!r) continue; if (!acc) acc = r.map(() => 0); r.forEach((x, i) => acc[i] += x); c++; }
      return acc && acc.map(x => x / c);
    };
    const union = rs => rs.length ? [Math.min(...rs.map(r => r[0])), Math.max(...rs.map(r => r[1]))] : null;
    const centreRun = (v, tol = 6) => { const r = fx(v).find(([a, b]) => a <= tol && b >= -tol); return r && [r[0], r[1]]; };
    return { fx, depth, smooth, union, centreRun };
  }

  // ── 3. Rig ────────────────────────────────────────────────────────────────
  const NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'uaR', 'faR', 'hR', 'uaL', 'faL', 'hL', 'thR', 'shR', 'ftR', 'thL', 'shL', 'ftL',
    'jaw', 'ixR', 'fnR', 'tbR', 'ixL', 'fnL', 'tbL', 'toeR', 'toeL'];
  const B = Object.fromEntries(NAMES.map((n, i) => [n, i]));
  const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15, 4, 7, 7, 7, 10, 10, 10, 13, 16];
  // Bones for a ring at card row v: regions separated by [edge, band] blends.
  function blend(v, bones, edges) {
    for (let k = 0; k < edges.length; k++) {
      const [e, bd] = edges[k];
      if (v < e - bd) return [bones[k], bones[k], 0];
      if (v <= e + bd) return [bones[k], bones[k + 1], ss(e - bd, e + bd, v)];
    }
    const last = bones[bones.length - 1];
    return [last, last, 0];
  }

  // ── 4. Build ──────────────────────────────────────────────────────────────
  function build(img) {
    const K = key(img), { fx, depth, smooth, union, centreRun } = measurer(K.mask);
    const P = [], NB = [], BW = [], AX = [], KD = [], I = [], FIX = new Map();

    // rings: [{c:[x,y,z], rx, rz, e, bone:[a,b,w], vb?:(x,z,R)=>[a,b,w]}] top → bottom.
    function loft(rings, sides, caps, kind) {
      const base = P.length / 3;
      for (const R of rings) for (let j = 0; j < sides; j++) {
        const t = (j / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), ex = 2 / R.e;
        const x = R.c[0] + R.rx * Math.sign(c) * Math.pow(Math.abs(c), ex), z = R.c[2] + R.rz * Math.sign(s) * Math.pow(Math.abs(s), ex);
        const bw = R.vb ? R.vb(x, z, R) : R.bone;
        P.push(x, R.c[1], z); NB.push(bw[0], bw[1]); BW.push(bw[2]); AX.push(R.c[0], R.c[1], R.c[2]); KD.push(kind);
      }
      for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
        const a = base + i * sides + j, b = base + i * sides + (j + 1) % sides, c = a + sides, d = b + sides;
        I.push(a, c, b, b, c, d);
      }
      const cap = (ri, dy) => {
        const R = rings[ri], ci = P.length / 3;
        P.push(R.c[0], R.c[1] + dy, R.c[2]); NB.push(R.bone[0], R.bone[1]); BW.push(R.bone[2]); AX.push(R.c[0], R.c[1], R.c[2]); KD.push(kind);
        for (let j = 0; j < sides; j++) I.push(ci, base + ri * sides + j, base + ri * sides + (j + 1) % sides);
      };
      if (caps.top != null) cap(0, caps.top);
      if (caps.bot != null) cap(rings.length - 1, -caps.bot);
    }

    // A tapered box with flat faces (PS2 hands). Frame: d = down the part, a = across
    // (z in bind pose), n = palm normal (x). Top centre c0 → bottom centre c1.
    function fbox(c0, c1, w0, w1, t0, t1, bone, nx) {
      const cr = (c, w, t, sa, sn) => [c[0] + sn * t / 2 * nx, c[1], c[2] + sa * w / 2];
      const k = [cr(c0, w0, t0, -1, -1), cr(c0, w0, t0, 1, -1), cr(c0, w0, t0, 1, 1), cr(c0, w0, t0, -1, 1),
        cr(c1, w1, t1, -1, -1), cr(c1, w1, t1, 1, -1), cr(c1, w1, t1, 1, 1), cr(c1, w1, t1, -1, 1)];
      const ctr = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2, (c0[2] + c1[2]) / 2];
      const quads = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
      for (const q of quads) {
        const base = P.length / 3, A = k[q[0]], Bq = k[q[1]], Cq = k[q[2]];
        let n = [(Bq[1] - A[1]) * (Cq[2] - A[2]) - (Bq[2] - A[2]) * (Cq[1] - A[1]), (Bq[2] - A[2]) * (Cq[0] - A[0]) - (Bq[0] - A[0]) * (Cq[2] - A[2]), (Bq[0] - A[0]) * (Cq[1] - A[1]) - (Bq[1] - A[1]) * (Cq[0] - A[0])];
        const fc = q.reduce((s, i) => [s[0] + k[i][0] / 4, s[1] + k[i][1] / 4, s[2] + k[i][2] / 4], [0, 0, 0]);
        if (n[0] * (fc[0] - ctr[0]) + n[1] * (fc[1] - ctr[1]) + n[2] * (fc[2] - ctr[2]) < 0) n = n.map(x => -x);
        const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map(x => x / l);
        for (const i of q) { FIX.set(P.length / 3, n); P.push(...k[i]); NB.push(bone, bone); BW.push(0); AX.push(...ctr); KD.push(KIND.skin); }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }

    // ── Arms first (data only): the torso yoke needs the arm axis. Measured where they
    // hang free below the armpit, extrapolated up to the shoulder by a straight fit.
    const armData = sideSign => {
      const pick = v => { const rs = fx(v).filter(([a, b]) => sideSign < 0 ? b < -62 : a > 62); return union(rs); };
      const fit = []; for (let v = 340; v <= 384; v += 4) { const r = smooth(pick, v, 1); if (r) fit.push([v, (r[0] + r[1]) / 2, (r[1] - r[0]) / 2]); }
      const n = fit.length, mv = fit.reduce((s, q) => s + q[0], 0) / n, mx = fit.reduce((s, q) => s + q[1], 0) / n;
      const slope = fit.reduce((s, q) => s + (q[0] - mv) * (q[1] - mx), 0) / fit.reduce((s, q) => s + (q[0] - mv) ** 2, 0);
      const r0 = fit.reduce((s, q) => s + q[2], 0) / n;
      return { pick, r0, axis: v => mx + slope * (v - mv) };
    };
    const ADR = armData(-1), ADL = armData(1);
    const SH_V = 258; // shoulder joint row
    // v3: the elbow sits about 55% of the way from shoulder to wrist (it was at row 372,
    // next to the wrist, so "bending the elbow" only bent the cuff).
    const EL_V = 338, HIP_V = 422, KNEE_V = 530;

    // ── Head: hair down to the chin. Below the mouth the card's collar touches the jaw,
    // so the jaw profile is set from the measured face (front view rows 197–211).
    const JAW = { 197: 22, 201: 19, 205: 15, 208: 11, 211: 6 };
    const z192 = smooth(depth, 192, 1) || [34, -30];
    const headRows = [124, 128, 134, 141, 149, 157, 165, 172, 179, 185, 190, 194, 197, 201, 205, 208, 211];
    const headRings = headRows.map(v => {
      let hw, cx, zf, zb;
      if (v <= 194) {
        const f = smooth(centreRun, v, 1) || [-20, 20], z = smooth(depth, v, 1) || [30, -30];
        hw = (f[1] - f[0]) / 2; cx = (f[0] + f[1]) / 2; zf = z[0]; zb = z[1];
      } else {
        const t = (v - 194) / (CARD.chin - 194);
        hw = JAW[v]; cx = 0; zf = z192[0] - (v - 194) * 0.35; zb = lerp(z192[1], zf - 22, t);
      }
      const zc = (zf + zb) / 2, rz = (zf - zb) / 2;
      // Lower face follows the jaw (front of the head only); the rest is the rigid head.
      const vb = v > CARD.mouth ? (x, z) => [B.head, B.jaw, ss(-0.25, 0.55, (z - zc) / rz) * (v >= 201 ? 1 : 0.7)] : null;
      return { v, c: [cx, Y(v), zc], rx: Math.max(hw, 4), rz: Math.max(rz, 4), e: 2.15, bone: v >= CARD.chin ? [B.head, B.jaw, 0.6] : [B.head, B.head, 0], vb };
    });
    const h0 = P.length / 3;
    loft(headRings, 16, { top: 3, bot: 1 }, KIND.head);
    // A nose ridge and chin on the front column (j = 4 faces +z), so the profile has a silhouette.
    const BUMP = { 172: 1.5, 179: 4.5, 185: 7.5, 190: 3, 194: 1, 201: 1.5, 205: 2.5, 208: 1.5 };
    headRings.forEach((r, i) => { const b = BUMP[r.v]; if (b) P[(h0 + i * 16 + 4) * 3 + 2] += b; });

    // ── Neck: tucked behind the jaw, down inside the collar. The bend lives here.
    const neckRows = [203, 207, 212, 217, 222, 228, 234];
    const neck0 = P.length / 3;
    loft(neckRows.map(v => ({ c: [0, Y(v), -4], rx: 13, rz: 13, e: 2, bone: blend(v, [B.head, B.neck], [[213, 6]]) })), 8, {}, KIND.limb);
    const neckVerts = [neck0, P.length / 3]; // face.js replaces this tube with the sculpted neck

    // ── Torso (puffer) with a shoulder yoke: it reaches out to the arm axis at shoulder
    // height, then tapers in to the chest by the armpit. Outer yoke vertices share
    // weight with the upper arm so raised arms pull the shoulder with them.
    const torsoCap = v => v < 262 ? 62 : v < 340 ? 62 + (v - 262) / 78 * 4 : 999;
    const torsoRows = [205, 210, 216, 222, 230, 240, 246, 252, 259, 266, 274, 282, 291, 300, 318, 336, 354, 372, 390, 408, 424, 438, 450]; // A5: extra rows round the shoulder
    loft(torsoRows.map(v => {
      // Where the legs split (the crotch, ~row 446) the centre run is gone: span both legs there,
      // or the bottom ring took one leg's run and the torso funnelled onto his right thigh.
      const f = smooth(q => { const rs = fx(q); if (q >= 444) return union(rs.filter(([a, b]) => Math.abs(a) < 100 && Math.abs(b) < 100)); const r = rs.find(([a, b]) => a <= 4 && b >= -4) || rs.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0]; return r && [r[0], r[1]]; }, v) || [-60, 60];
      const z = smooth(depth, Math.max(v, 216)) || [40, -40];
      let hw = (f[1] - f[0]) / 2, cx = (f[0] + f[1]) / 2;
      const ax = (Math.abs(ADR.axis(v)) + Math.abs(ADL.axis(v))) / 2;
      if (v < 336) {
        const yoke = v <= SH_V ? ax : lerp(ax, torsoCap(v), ss(SH_V, 312, v));
        if (hw > yoke) { hw = yoke; cx = 0; }
      }
      if (v <= 216) { hw = v < 208 ? 40 : Math.min(hw, 44); cx = 0; }
      // The last ring (the crotch) tucks inside the tops of the legs, so the legs carry the silhouette
      // from the hem down and the torso's bottom never shows as a shelf across the thighs.
      const tuck = v >= 450 ? [.8, .85] : v >= 438 ? [.9, .92] : [1, 1];
      const ring = { c: [cx, Y(v), (z[0] + z[1]) / 2], rx: hw * tuck[0], rz: (z[0] - z[1]) / 2 * tuck[1], e: 2.7, bone: blend(v, [B.neck, B.chest, B.spine, B.hips], [[218, 6], [340, 26], [416, 22]]) };
      const fade = 1 - ss(286, 330, v);
      // The seat of the jeans (below the belt) bends with each thigh, so its lower edge swings with
      // the legs instead of staying with the hips as a shelf across them ("thighs cut in half").
      if (v >= 438) ring.vb = (x) => { // rows 438 and 450: fully on the hips (blend above), so hips → thigh
        const w = (v >= 450 ? .85 : .35) * ss(6, 30, Math.abs(x));
        return w > 0.001 ? [B.hips, x < 0 ? B.thR : B.thL, w] : ring.bone;
      };
      if (v >= 222 && fade > 0) ring.vb = (x) => {
        const w = 0.5 * fade * ss(0.55, 1, Math.abs(x) / hw);
        return w > 0.001 ? [ring.bone[0], x < 0 ? B.uaR : B.uaL, w] : ring.bone;
      };
      return ring;
    }), 20, { top: 2, bot: 3 }, KIND.body); // A5: 20 sides (was 12)

    // ── Arms + puffer deltoid caps + modeled hands.
    const arm = (sideSign, AD) => {
      const rows = [238, 248, 254, 260, 266, 274, 290, 306, 322, 330, 338, 345, 352, 366, 380, 393, 404, 410]; // A5: extra rows at shoulder + elbow
      const bones = sideSign < 0 ? [B.chest, B.uaR, B.faR, B.hR] : [B.chest, B.uaL, B.faL, B.hL];
      loft(rows.map(v => {
        let cx, hw;
        if (v < 340) { cx = AD.axis(v); hw = AD.r0 * lerp(0.9, 1, ss(250, 330, v)); }
        else { const r = smooth(AD.pick, v, 1) || [AD.axis(v) - 10, AD.axis(v) + 10]; cx = (r[0] + r[1]) / 2; hw = (r[1] - r[0]) / 2; }
        return { c: [cx, Y(v), 2], rx: Math.max(hw, 5), rz: Math.max(hw * 1.12, 6), e: 2.2, bone: blend(v, bones, [[240, 3], [EL_V, 14], [406, 3]]) };
      }), 12, { top: 2, bot: 2 }, KIND.limb); // A5: 12 sides (was 8)

      // Deltoid: a squashed sphere around the shoulder joint, moving with the upper arm.
      const sx = AD.axis(SH_V), r = AD.r0 * 1.06, ua = bones[1];
      const sphere = [0.16, 0.34, 0.52, 0.7, 0.86].map(t => {
        const a = t * Math.PI, ry = Math.cos(a) * r * 0.9, rad = Math.sin(a);
        return { c: [sx, Y(SH_V) + ry, 2], rx: Math.max(r * rad, 3), rz: Math.max(r * 1.18 * rad, 3), e: 2, bone: [ua, ua, 0] };
      });
      loft(sphere, 12, { top: r * 0.1, bot: r * 0.1 }, KIND.limb);

      // Hand: palm, index finger, three-finger block, thumb. Palm faces the thigh.
      const nx = -sideSign, wr = smooth(AD.pick, 404, 1), wx = wr ? (wr[0] + wr[1]) / 2 : AD.axis(404), er = smooth(AD.pick, 372, 1);
      const hand = sideSign < 0 ? { h: B.hR, ix: B.ixR, fn: B.fnR, tb: B.tbR } : { h: B.hL, ix: B.ixL, fn: B.fnL, tb: B.tbL };
      fbox([wx, Y(404), 7], [wx, Y(428), 8], 25, 31, 16, 14, hand.h, nx);
      fbox([wx, Y(427), 20], [wx + nx, Y(449), 21], 8, 7, 11, 9, hand.ix, nx);
      fbox([wx, Y(427), 2], [wx + nx, Y(446), 1], 22, 19, 11, 9, hand.fn, nx);
      fbox([wx + nx * 6, Y(408), 20], [wx + nx * 9, Y(428), 27], 10, 8, 10, 8, hand.tb, nx);
      return {
        shoulder: [sx, Y(SH_V), 2], elbow: [AD.axis(EL_V), Y(EL_V), 2],
        wrist: [wx, Y(405), 7], tip: [wx, Y(436), 8],
        index: [wx, Y(428), 20], fingers: [wx, Y(428), 2], thumb: [wx + nx * 6, Y(409), 20], indexTip: [wx + nx, Y(449), 21],
      };
    };
    const AR = arm(-1, ADR), AL = arm(1, ADL);

    // ── Legs (baggy jeans + white sneakers). Side depth is shared; the toe pushes forward.
    // Shoe landmarks (side views): heel z −40, ball z 26, toe tip z 59; sole on the ground.
    const BALL_Z = 26, HEEL_Z = -40, TOE_Z = 59;
    const leg = sideSign => {
      const pick = v => { const rs = fx(Math.max(v, 460)).filter(([a, b]) => Math.abs(a) < 130 && Math.abs(b) < 130 && (sideSign < 0 ? (a + b) / 2 < 0 : (a + b) / 2 > 0)); return rs.length ? (sideSign < 0 ? rs[0] : rs[rs.length - 1]) : null; };
      const rows = [424, 434, 444, 458, 470, 484, 498, 512, 519, 526, 533, 540, 554, 568, 582, 596, 610, 622, 634, 646, 656, 664, 669]; // A5: extra rows round the knee
      // Round 8: each leg starts at the hips (424), shaped as its half of them, just inside the torso
      // there and a touch outside it by 434; the torso's last rings tuck inside. So the legs carry the surface from below the
      // belt down and no edge of the torso cuts across the thighs when they swing.
      const hipHalf = v => { const h = union(fx(v).filter(([a, b]) => Math.abs(a) < 100 && Math.abs(b) < 100)); return h && (sideSign < 0 ? [h[0], -1] : [1, h[1]]); };
      const rings = rows.map(v => {
        const hip = v < 452, f = (hip ? smooth(hipHalf, v) : smooth(pick, v)) || [sideSign * 80, sideSign * 20];
        const z = smooth(depth, hip ? v : Math.max(v, 460)) || [30, -30], grow = v < 430 ? [.93, .93] : v < 440 ? [1, 1.03] : [1, 1]; // [x, z]: the top ring starts just inside the torso (no rim), then swells out front and back
        const bones = sideSign < 0 ? [B.hips, B.thR, B.shR, B.ftR] : [B.hips, B.thL, B.shL, B.ftL], toe = sideSign < 0 ? B.toeR : B.toeL;
        const ring = { c: [(f[0] + f[1]) / 2, Y(v), (z[0] + z[1]) / 2], rx: Math.max((f[1] - f[0]) / 2, 6) * grow[0], rz: Math.max((z[0] - z[1]) / 2, 6) * grow[1], e: hip ? 2.7 : v > 628 ? 2.6 : 2.2, bone: blend(v, bones, [[452, 6], [KNEE_V, 18], [628, 8]]) };
        // The front of the shoe below the hem bends at the ball of the foot.
        if (v >= 640) ring.vb = (x, z) => { const w = ss(BALL_Z - 10, BALL_Z + 10, z); return w > 0.001 ? [bones[3], toe, w] : ring.bone; };
        return ring;
      });
      loft(rings, 14, { bot: 1 }, KIND.body); // A5: 14 sides (was 8)
      const at = v => rings[rows.indexOf(v)], fx0 = at(622).c[0]; // joints by row, so added rows don't move them
      // Hip joint inside the jacket hem (real proportions), knee at ~52% of hip → ankle.
      return { hip: [at(458).c[0], Y(HIP_V), at(458).c[2]], knee: [at(526).c[0], Y(KNEE_V), at(526).c[2] - 2], ankle: [fx0, Y(628), at(596).c[2] - 4],
        ball: [fx0, 5, BALL_Z], heel: [fx0, 2, HEEL_Z], toe: [fx0, 4, TOE_Z], toePivot: [fx0, Y(662), BALL_Z] };
    };
    const LR = leg(-1), LL = leg(1);

    // Smooth normals, each face oriented away from its rings' axis; boxes keep flat normals.
    const nrm = new Float32Array(P.length);
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
      if (FIX.has(a)) continue;
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      let ox = 0, oy = 0, oz = 0;
      for (const k of [a, b, c]) { ox += P[k * 3] - AX[k * 3]; oy += P[k * 3 + 1] - AX[k * 3 + 1]; oz += P[k * 3 + 2] - AX[k * 3 + 2]; }
      if (nx * ox + ny * oy + nz * oz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const k of [a, b, c]) { nrm[k * 3] += nx; nrm[k * 3 + 1] += ny; nrm[k * 3 + 2] += nz; }
    }
    for (let k = 0; k < nrm.length; k += 3) { const l = Math.hypot(nrm[k], nrm[k + 1], nrm[k + 2]) || 1; nrm[k] /= l; nrm[k + 1] /= l; nrm[k + 2] /= l; }
    for (const [k, n] of FIX) { nrm[k * 3] = n[0]; nrm[k * 3 + 1] = n[1]; nrm[k * 3 + 2] = n[2]; }

    const pivots = [
      [0, Y(452), 2], [0, Y(400), 2], [0, Y(335), 2], [0, Y(228), -3], [0, Y(206), -6],
      AR.shoulder, AR.elbow, AR.wrist, AL.shoulder, AL.elbow, AL.wrist,
      LR.hip, LR.knee, LR.ankle, LL.hip, LL.knee, LL.ankle,
      [0, Y(184), -12],
      AR.index, AR.fingers, AR.thumb, AL.index, AL.fingers, AL.thumb,
      LR.toePivot, LL.toePivot,
    ];

    return {
      card: CARD, PX, names: NAMES, B, parent: PARENT, pivots, KIND,
      handTip: { R: AR.tip, L: AL.tip }, indexTip: { R: AR.indexTip, L: AL.indexTip },
      legs: { R: LR, L: LL }, arms: { R: AR, L: AL }, headRings: headRings.map(r => ({ v: r.v, c: r.c, rx: r.rx, rz: r.rz, e: r.e })),
      pos: new Float32Array(P), nrm, axis: new Float32Array(AX), bone: new Float32Array(NB), w: new Float32Array(BW), kind: new Float32Array(KD), idx: new Uint16Array(I),
      tris: I.length / 3, verts: P.length / 3, skinTone: K.skinTone, skinFace: K.skinFace, neckVerts,
      atlas: { rgba: K.rgba, body: K.body, W: K.W, H: K.H }, mask: K.mask, armOwn: K.armOwn,
    };
  }

  // ── 5. Forward kinematics ─────────────────────────────────────────────────
  // pose = { rot: { name: [rx, ry, rz] (degrees) }, hips: [dx, dy, dz] (px) }.
  // Conventions (model faces +z, his left is +x): negative rx swings a limb forward,
  // positive rx bends a knee; +rz moves the left arm outward, −rz the right arm.
  // Fingers: +rz curls the right hand's fingers into the palm, −rz the left's.
  // Jaw: +rx opens the mouth.
  // pose.q = { name: [x, y, z, w] } (quaternions, model axes) overrides pose.rot for that bone.
  const D2R = Math.PI / 180, NB_ = NAMES.length;
  function skin(model, pose) {
    const { m4, quat } = window.PS2, mats = new Float32Array(NB_ * 16), world = [];
    for (let i = 0; i < NB_; i++) {
      const p = model.pivots[i], n = NAMES[i], q = pose.q && pose.q[n], r = !q && pose.rot && pose.rot[n];
      const R = q ? quat.mat(q) : r ? quat.mat(quat.euler(r[0], r[1], r[2])) : null;
      let L;
      if (R) { // T(p) · R · T(−p)
        L = R; L[12] = p[0] - (R[0] * p[0] + R[4] * p[1] + R[8] * p[2]); L[13] = p[1] - (R[1] * p[0] + R[5] * p[1] + R[9] * p[2]); L[14] = p[2] - (R[2] * p[0] + R[6] * p[1] + R[10] * p[2]);
      } else L = m4.id();
      if (i === 0 && pose.hips) { L[12] += pose.hips[0]; L[13] += pose.hips[1]; L[14] += pose.hips[2]; }
      world[i] = PARENT[i] < 0 ? L : m4.mul(world[PARENT[i]], L);
      mats.set(world[i], i * 16);
    }
    return { mats, world };
  }
  // Root transform: position in metres, yaw/pitch/roll in radians. Feet stand on y = 0.
  function rootMatrix(x, y, z, yaw = 0, pitch = 0, roll = 0, pivotY = 0) {
    const { m4 } = window.PS2;
    let M = m4.mul(m4.T(x, y, z), m4.ry(yaw));
    if (pitch || roll) M = m4.mul(M, m4.mul(m4.T(0, pivotY, 0), m4.mul(m4.rx(pitch), m4.mul(m4.rz(roll), m4.T(0, -pivotY, 0)))));
    return m4.mul(M, m4.S(PX));
  }
  function handWorld(model, sk, root) {
    const { m4 } = window.PS2;
    const r = m4.apply(root, m4.apply(sk.world[B.hR], model.handTip.R));
    const l = m4.apply(root, m4.apply(sk.world[B.hL], model.handTip.L));
    return { R: r, L: l, mid: [(r[0] + l[0]) / 2, (r[1] + l[1]) / 2, (r[2] + l[2]) / 2] };
  }
  // World position of any bone's pivot (after posing), e.g. for IK and look-at.
  function boneWorld(model, sk, root, name) {
    const { m4 } = window.PS2, i = B[name];
    return m4.apply(root, m4.apply(sk.world[i], model.pivots[i]));
  }

  window.Ish = { CARD, PX, NAMES, B, build, skin, rootMatrix, handWorld, boneWorld, loadCard: src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; }) };
})();
