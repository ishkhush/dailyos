/* Retro mockup v3: Ish's move set, keyed by hand (30 fps) the way a Blender animator blocks,
   breaks down and splines a shot. Sign conventions are in ish.js; feet are IK controllers
   F(dx, dy, dz, roll, yaw, toe, knee) in card px from the bind pose (1 m ≈ 304 px).

   Rules from the research, applied below:
   - Run: Contact → Down (lowest, squashed) → Push → Peak (airborne); hips bob and yaw toward
     the forward leg, shoulders counter-rotate, arms pump at ~90° opposite the legs, the head
     stays level. Acceleration steps lean hard and are short.
   - Punches: load → explode → hit (2-frame hold) → recoil faster than the way out. Hips turn
     before the chest, the chest before the arm (offsets); the back heel pivots; the fist turns
     over; the other hand guards the chin; the head moves off the centre line. Jab: no wind-up.
   - Point: anticipation (hand to chest) → the arm sweeps out on an arc → the index straightens
     two frames late, overshoots, settles → a moving hold. */
(function () {
  'use strict';
  const A = window.IshAnim, { clip, merge, add, prof, clamp, lerp } = A;
  const F = (dx = 0, dy = 0, dz = 0, roll = 0, yaw = 0, toe, knee) => [dx, dy, dz, roll, yaw, toe, knee];

  // ── hands ──
  const relaxR = { fnR: [0, 0, 20], ixR: [0, 0, 14], tbR: [10, 0, 6] }, relaxL = { fnL: [0, 0, -20], ixL: [0, 0, -14], tbL: [10, 0, -6] };
  const fistR = { fnR: [0, 0, 100], ixR: [0, 0, 100], tbR: [45, 0, 30] }, fistL = { fnL: [0, 0, -100], ixL: [0, 0, -100], tbL: [45, 0, -30] };
  const looseR = { fnR: [0, 0, 70], ixR: [0, 0, 62], tbR: [30, 0, 18] }, looseL = { fnL: [0, 0, -70], ixL: [0, 0, -62], tbL: [30, 0, -18] };
  const pointR = { fnR: [0, 0, 100], ixR: [0, 0, -4], tbR: [40, 0, 25] };
  const thumbR = { fnR: [0, 0, 100], ixR: [0, 0, 100], tbR: [-6, 0, -24] };
  const gripR = { fnR: [0, 0, 78], ixR: [0, 0, 72], tbR: [30, 0, 10] }, gripL = { fnL: [0, 0, -78], ixL: [0, 0, -72], tbL: [30, 0, -10] };
  const R = rot => ({ rot });

  // ── stances ──
  const STAND = {
    rot: Object.assign({ hips: [0, 0, -2], spine: [1, 0, 0], chest: [0, 0, 1.5], neck: [2, 0, 0], head: [0, 0, 0], uaR: [2, 0, -4], faR: [-12, 0, 0], hR: [0, 0, 4], uaL: [2, 0, 4], faL: [-12, 0, 0], hL: [0, 0, -4], jaw: [0, 0, 0] }, relaxR, relaxL),
    hips: [-5, -5, 0], feet: { R: F(-4, 0, -2, 0, -8), L: F(6, 0, 4, 0, 10) }, look: .45, face: 0,
  };
  // Orthodox fighting stance: left foot forward, bladed hips, fists up.
  const GUARD = {
    rot: Object.assign({ hips: [4, -24, 0], spine: [6, 0, 0], chest: [2, -6, 0], neck: [4, 0, 0], head: [6, 12, 0], uaR: [-48, 0, 20], faR: [-134, 0, 0], hR: [0, 0, 8], uaL: [-66, 0, -10], faL: [-104, 0, 0], hL: [0, 0, -6] }, fistR, fistL),
    hips: [0, -22, 0], feet: { R: F(-10, 0, -58, 12, -32), L: F(8, 0, 52, 0, 16) }, look: .7,
  };

  // ── idles: one per energy level (0 = not set → Okay) ──
  const breathe = (p, k) => add(p, R({ chest: [-1.6 * k, 0, 0], neck: [.8 * k, 0, 0], uaR: [0, 0, -1.5 * k], uaL: [0, 0, 1.5 * k] }), { hips: [0, .8 * k, 0] });
  const okay = clip({
    loop: true, len: 120,
    keys: [
      [0, STAND],
      [30, merge(breathe(STAND, 1), { look: .5 })],
      [55, merge(STAND, { hips: [-2, -5, 0], look: .2 }, R(Object.assign({}, STAND.rot, { hips: [0, 0, -.5], head: [2, 14, 0] })))],
      [75, merge(breathe(STAND, 1), { hips: [-1, -4.2, 0], look: .25 }, R(Object.assign({}, STAND.rot, { hips: [0, 0, 0], chest: [-1.6, 0, 0], head: [1, 10, 0] })))],
      [100, merge(STAND, { look: .55 })],
    ],
    offsets: { chest: 2, neck: 3, head: 4, uaR: 3, uaL: 3, faR: 5, faL: 5 },
  });
  const SLUMP = merge(STAND, R(Object.assign({}, STAND.rot, { spine: [8, 0, 0], chest: [7, 0, 0], neck: [6, 0, 0], head: [12, 0, 2], uaR: [-4, 0, 3], uaL: [-4, 0, -3], faR: [-6, 0, 0], faL: [-6, 0, 0] })), { hips: [-3, -8, 0], look: .15 });
  const low = clip({
    loop: true, len: 180,
    keys: [
      [0, SLUMP],
      [45, add(SLUMP, R({ chest: [-2, 0, 0] }), { hips: [0, 1, 0] })],
      [80, SLUMP],
      // the yawn: chest rises, head tips back, jaw opens, then a long sag
      [100, merge(SLUMP, R(Object.assign({}, SLUMP.rot, { chest: [-4, 0, 0], neck: [-6, 0, 0], head: [-14, 0, -3], jaw: [16, 0, 0], uaR: [-8, 0, -8], uaL: [-8, 0, 8] })), { hips: [-3, -4, 0] })],
      [118, merge(SLUMP, R(Object.assign({}, SLUMP.rot, { chest: [-3, 0, 0], neck: [-5, 0, 0], head: [-12, 0, -2], jaw: [18, 0, 0] })), { hips: [-3, -5, 0] })],
      [136, add(SLUMP, R({ chest: [2, 0, 0], head: [4, 0, 0] }), { hips: [0, -2, 0] })],
      [160, SLUMP],
    ],
    offsets: { neck: 3, head: 5, uaR: 4, uaL: 4, jaw: 2 },
  });
  const TIRED = merge(STAND, R(Object.assign({}, STAND.rot, { spine: [4, 0, 0], chest: [3, 0, 0], head: [7, 0, 0] })), { look: .3 });
  const tired = clip({
    loop: true, len: 150,
    keys: [
      [0, merge(TIRED, { hips: [-9, -7, 0] }, R(Object.assign({}, TIRED.rot, { hips: [0, 0, -4], chest: [3, 0, 3] })))],
      [40, merge(TIRED, { hips: [-9, -7, 0] }, R(Object.assign({}, TIRED.rot, { hips: [0, 0, -4], chest: [2, 0, 3] })))],
      [75, merge(TIRED, { hips: [8, -8, 0] }, R(Object.assign({}, TIRED.rot, { hips: [0, 0, 4], chest: [4, 0, -3], head: [9, 0, 2] })))],
      [92, add(merge(TIRED, { hips: [8, -9, 0] }, R(Object.assign({}, TIRED.rot, { hips: [0, 0, 4], chest: [4, 0, -3] }))), R({ chest: [-3, 0, 0], uaR: [0, 0, -3], uaL: [0, 0, 3] }))], // sigh in
      [112, merge(TIRED, { hips: [8, -9, 0] }, R(Object.assign({}, TIRED.rot, { hips: [0, 0, 4], chest: [6, 0, -3], head: [11, 0, 2] })))],
    ],
    offsets: { chest: 3, head: 5, uaR: 4, uaL: 4 },
  });
  const good = clip({
    loop: true, len: 40,
    keys: [
      [0, merge(STAND, { hips: [-2, -4, 0], look: .55 })],
      [10, merge(STAND, { hips: [-2, -10, 0], look: .55 }, R(Object.assign({}, STAND.rot, { head: [4, 0, -2], uaR: [-3, 0, -4], uaL: [3, 0, 4] })), { feet: { R: F(-4, 0, -2, 0, -8), L: F(6, 0, 4, 0, 10) } })],
      [20, merge(STAND, { hips: [2, -4, 0], look: .55 })],
      [30, merge(STAND, { hips: [2, -10, 0], look: .55 }, R(Object.assign({}, STAND.rot, { head: [4, 0, 2], uaR: [3, 0, -4], uaL: [-3, 0, 4] })))],
    ],
    offsets: { head: 2, uaR: 3, uaL: 3, faR: 4, faL: 4 },
  });
  const PEAKG = merge(GUARD, R(Object.assign({}, GUARD.rot, { uaR: [-30, 0, 20], faR: [-118, 0, 0], uaL: [-42, 0, -10], faL: [-96, 0, 0] })), { look: .75, face: .25 });
  const peak = clip({
    loop: true, len: 30,
    keys: [
      [0, merge(PEAKG, { hips: [0, -26, 0], feet: { R: F(-10, 0, -58, 26, -32), L: F(8, 0, 52, 20, 16) } })],
      [7, merge(PEAKG, { hips: [0, -14, 2], feet: { R: F(-10, 6, -56, 30, -32), L: F(8, 6, 55, 26, 16) } })],
      [15, merge(PEAKG, { hips: [0, -26, 0], feet: { R: F(-10, 0, -60, 26, -32), L: F(8, 0, 50, 20, 16) } }, R(Object.assign({}, PEAKG.rot, { head: [7, 10, 2] })))],
      [22, merge(PEAKG, { hips: [0, -14, -2], feet: { R: F(-10, 6, -60, 30, -32), L: F(8, 6, 52, 26, 16) } })],
    ],
    offsets: { chest: 1, head: 2, uaR: 2, uaL: 2, faR: 3, faL: 3 },
  });
  const IDLE = [okay, low, tired, okay, good, peak];

  // ── intro: the glance after PRESS START, the set, the run body cycle and lean ──
  const glance = clip({
    len: 16,
    keys: [
      [0, merge(STAND, { look: .45, face: 0 })],
      [5, merge(STAND, { look: 1, face: .45 }, R(Object.assign({}, STAND.rot, { neck: [-2, 0, 0], head: [-4, 0, 0] })))],
      [9, merge(STAND, { look: 1, face: .6 }, R(Object.assign({}, STAND.rot, { neck: [8, 0, 0], head: [14, 0, 0] })))], // the nod
      [13, merge(STAND, { look: 1, face: .5 }, R(Object.assign({}, STAND.rot, { neck: [1, 0, 0], head: [-2, 0, 0] })))],
      [16, merge(STAND, { look: .8, face: .4 })],
    ],
    offsets: { head: 1, jaw: 1 },
  });
  // Set: weight drops and loads forward, arms take the sprinter's split (first drive).
  const SET = { rot: Object.assign({ hips: [24, 0, 0], spine: [5, 0, 0], chest: [1, 0, 0], neck: [-5, 0, 0], head: [-13, 0, 0], uaR: [40, 0, -6], faR: [-64, 0, 0], uaL: [-54, 0, 6], faL: [-96, 0, 0] }, looseR, looseL), hips: [0, -30, 10], look: 0, face: .2 };
  // Run body: frame 0 = right contact, 8 = left contact. Feet come from the planner.
  const RUN = (k, side) => {
    const s = side; // +1 right leg forward
    return {
      rot: Object.assign({
        hips: [11, 12 * s * k, 0], spine: [3, 0, 0], chest: [1, -18 * s * k, 0], neck: [0, 0, 0], head: [-8, 8 * s * k, 0],
        uaR: [s > 0 ? 52 : -62, 0, -8], faR: [s > 0 ? -66 : -96, 0, 0], hR: [0, 0, 0],
        uaL: [s > 0 ? -62 : 52, 0, 8], faL: [s > 0 ? -96 : -66, 0, 0], hL: [0, 0, 0],
      }, looseR, looseL),
    };
  };
  const runBody = clip({
    loop: true, len: 16,
    keys: [
      [0, merge(RUN(1, 1), { hips: [0, -12, 0] })],
      [2, merge(R({ hips: [11, 6, -3] }), { hips: [0, -30, 0] })],
      [4, { hips: [0, -10, 0] }],
      [6, merge(R({ hips: [11, 0, 0] }), { hips: [0, 2, 0] })],
      [8, merge(RUN(1, -1), { hips: [0, -12, 0] })],
      [10, merge(R({ hips: [11, -6, 3] }), { hips: [0, -30, 0] })],
      [12, { hips: [0, -10, 0] }],
      [14, merge(R({ hips: [11, 0, 0] }), { hips: [0, 2, 0] })],
    ],
    offsets: { chest: 1, neck: 1, head: 1, uaR: 1, uaL: 1, faR: 2, faL: 2 },
  });
  // Extra lean while accelerating (additive, weighted by acceleration). A sprint start leans
  // the whole body in one line from the ankles (hips tip, spine stays long, eyes ahead), with
  // the hips carried in front of the feet; it is not a hunch.
  const LEAN = merge(R({ hips: [17, 0, 0], spine: [-2, 0, 0], chest: [-1, 0, 0], neck: [-4, 0, 0], head: [-10, 0, 0] }), { hips: [0, -6, 16] });

  // Walk to the glass: a swagger. Frame 0 = right contact, 16 = left contact.
  const WALK = s => ({
    rot: Object.assign({
      hips: [0, 7 * s, 0], spine: [-2, 0, 0], chest: [-3, -9 * s, 0], neck: [0, 0, 0], head: [3, 4 * s, 0],
      uaR: [s > 0 ? 22 : -24, 0, -5], faR: [s > 0 ? -10 : -24, 0, 0], hR: [0, 0, 6], uaL: [s > 0 ? -24 : 22, 0, 5], faL: [s > 0 ? -24 : -10, 0, 0], hL: [0, 0, -6],
    }, relaxR, relaxL),
  });
  const walkBody = clip({
    loop: true, len: 32,
    keys: [
      [0, merge(WALK(1), { hips: [0, -8, 0], look: .9, face: .15 })],
      [4, merge(R({ hips: [0, 5, -6], chest: [-3, -7, 4], head: [3, 3, -2] }), { hips: [0, -14, 0] })],
      [8, { hips: [0, -6, 0] }],
      [12, merge(R({ hips: [0, 0, 0], chest: [-3, 0, 0], head: [3, 0, 0] }), { hips: [0, 1, 0] })],
      [16, merge(WALK(-1), { hips: [0, -8, 0], look: .9, face: .15 })],
      [20, merge(R({ hips: [0, -5, 6], chest: [-3, 7, -4], head: [3, -3, 2] }), { hips: [0, -14, 0] })],
      [24, { hips: [0, -6, 0] }],
      [28, merge(R({ hips: [0, 0, 0], chest: [-3, 0, 0], head: [3, 0, 0] }), { hips: [0, 1, 0] })],
    ],
    offsets: { chest: 2, neck: 2, head: 2, uaR: 2, uaL: 2, faR: 4, faL: 4, hR: 5, hL: 5 },
  });

  // The drag: leaning back ~25°, arms locked on the slab edge; walking backwards.
  const DRAG = { rot: Object.assign({ hips: [-8, 0, 0], spine: [-10, 0, 0], chest: [-7, 0, 0], neck: [5, 0, 0], head: [9, 0, 0], uaR: [-64, 0, 10], uaL: [-64, 0, -10], faR: [-10, 0, 0], faL: [-10, 0, 0] }, gripR, gripL), hips: [0, -16, 0], look: 0 };
  const dragBody = clip({
    loop: true, len: 36,
    keys: [
      [0, merge(DRAG, { hips: [0, -14, 0] }, R(Object.assign({}, DRAG.rot, { chest: [-7, 5, 0], head: [9, -2, 0] })))],
      [6, merge(DRAG, { hips: [0, -20, 0] })],
      [18, merge(DRAG, { hips: [0, -14, 0] }, R(Object.assign({}, DRAG.rot, { chest: [-7, -5, 0], head: [9, 2, 0] })))],
      [24, merge(DRAG, { hips: [0, -20, 0] })],
    ],
    offsets: { chest: 2, head: 3 },
  });
  // Heave, additive over the drag: load (squat, lean in) → explode at frame 9 → pull → settle.
  const Z = { rot: {}, hips: [0, 0, 0] };
  const heave = clip({
    len: 36,
    keys: [
      [0, Z],
      [8, { rot: { hips: [10, 0, 0], spine: [14, 0, 0], chest: [6, 0, 0], neck: [-4, 0, 0], head: [-6, 0, 0], uaR: [-8, 0, 0], uaL: [-8, 0, 0], faR: [-6, 0, 0], faL: [-6, 0, 0] }, hips: [0, -18, 0] }],
      [9, { rot: { hips: [6, 0, 0], spine: [8, 0, 0], chest: [2, 0, 0], neck: [-2, 0, 0], head: [-2, 0, 0], uaR: [-4, 0, 0], uaL: [-4, 0, 0], faR: [-2, 0, 0], faL: [-2, 0, 0] }, hips: [0, -14, 0] }, { i: 'lin' }],
      [12, { rot: { hips: [-8, 0, 0], spine: [-14, 0, 0], chest: [-9, 0, 0], neck: [-6, 0, 0], head: [-12, 0, 0], uaR: [22, 0, 0], uaL: [22, 0, 0], faR: [12, 0, 0], faL: [12, 0, 0] }, hips: [0, -8, 0] }],
      [17, { rot: { hips: [-6, 0, 0], spine: [-11, 0, 0], chest: [-6, 0, 0], neck: [-3, 0, 0], head: [-7, 0, 0], uaR: [16, 0, 0], uaL: [16, 0, 0], faR: [8, 0, 0], faL: [8, 0, 0] }, hips: [0, -10, 0] }],
      [36, Z],
    ],
    offsets: { chest: 1, neck: 2, head: 2, uaR: 1, uaL: 1 },
  });

  // Fall: loses his grip, windmills, lands flat on his back with a bounce.
  // root: [backwards (m), y (m), 0, pitch (deg, pivot at the hips)]. Legs are FK here.
  const LIE = { rot: { hips: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [-10, 0, 0], uaR: [12, 0, -18], uaL: [12, 0, 18], faR: [-20, 0, 0], faL: [-20, 0, 0], thR: [-8, 0, 0], thL: [-4, 0, 0], shR: [10, 0, 0], shL: [6, 0, 0], ftR: [0, 0, 0], ftL: [0, 0, 0] }, hips: [0, 0, 0] };
  const fall = clip({
    len: 20,
    keys: [
      [0, merge(DRAG, R(Object.assign({}, DRAG.rot, { thR: [-10, 0, 0], shR: [8, 0, 0], thL: [6, 0, 0], shL: [10, 0, 0], ftR: [0, 0, 0], ftL: [0, 0, 0] })), { root: [0, 0, 0, 0], hips: [0, -14, 0] })],
      [2, { rot: Object.assign({ hips: [-6, 0, 0], spine: [-6, 0, 0], chest: [-4, 0, 0], neck: [10, 0, 0], head: [12, 0, 0], uaR: [-124, 0, 22], uaL: [-112, 0, -24], faR: [-34, 0, 0], faL: [-20, 0, 0], thR: [22, 0, 0], shR: [34, 0, 0], thL: [-6, 0, 0], shL: [8, 0, 0] }, relaxR, relaxL), hips: [0, -4, 0], root: [.08, 0, 0, -10] }],
      [4, { rot: { uaR: [-172, 0, 30], uaL: [-92, 0, -34], faR: [-40, 0, 0], faL: [-16, 0, 0], thR: [-34, 0, 0], shR: [36, 0, 0], thL: [-14, 0, 0], shL: [30, 0, 0], neck: [14, 0, 0], head: [16, 0, 0] }, root: [.18, -.08, 0, -36] }],
      [6, { rot: { uaR: [-110, 0, 34], uaL: [-160, 0, -30], faR: [-30, 0, 0], faL: [-38, 0, 0], thR: [-62, 0, 0], shR: [44, 0, 0], thL: [-44, 0, 0], shL: [52, 0, 0], neck: [16, 0, 0], head: [20, 0, 0] }, root: [.28, -.42, 0, -70] }],
      [8, merge(LIE, R(Object.assign({}, LIE.rot, { uaR: [16, 0, -26], uaL: [16, 0, 26], head: [-8, 0, 0], thR: [-14, 0, 0], thL: [-10, 0, 0] })), { root: [.35, -.8, 0, -90] }), { i: 'lin' }],
      [10, merge(LIE, R(Object.assign({}, LIE.rot, { thR: [-24, 0, 0], shR: [22, 0, 0], thL: [-16, 0, 0], shL: [16, 0, 0], head: [6, 0, 0], neck: [4, 0, 0] })), { root: [.35, -.76, 0, -85] })],
      [13, merge(LIE, { root: [.35, -.8, 0, -90] })],
      [20, merge(LIE, R(Object.assign({}, LIE.rot, { chest: [-2, 0, 0] })), { root: [.35, -.8, 0, -90] })],
    ],
    offsets: { head: 1, neck: 1, uaR: 1, uaL: 1, faR: 2, faL: 2, shR: 1, shL: 1 },
    events: [[8, 'impact']],
  });
  // Kip-up: rock back onto the shoulders, whip the legs, land in a crouch, stand.
  const TUCK = { rot: { thR: [-128, 0, 0], thL: [-122, 0, 0], shR: [118, 0, 0], shL: [114, 0, 0], uaR: [-168, 0, -6], uaL: [-168, 0, 6], faR: [-44, 0, 0], faL: [-44, 0, 0], spine: [18, 0, 0], chest: [10, 0, 0], neck: [10, 0, 0], head: [16, 0, 0], ftR: [-10, 0, 0], ftL: [-10, 0, 0] } };
  const CROUCH = { rot: { hips: [10, 0, 0], thR: [-80, 0, -6], thL: [-74, 0, 6], shR: [114, 0, 0], shL: [106, 0, 0], ftR: [-30, 0, 0], ftL: [-28, 0, 0], spine: [20, 0, 0], chest: [8, 0, 0], neck: [-8, 0, 0], head: [-16, 0, 0], uaR: [-42, 0, -12], uaL: [-36, 0, 12], faR: [-30, 0, 0], faL: [-30, 0, 0] }, hips: [0, -92, 0] };
  const kip = clip({
    len: 22,
    keys: [
      [0, merge(LIE, { root: [0, -.8, 0, -90] })],
      [3, merge(TUCK, { root: [0, -.72, 0, -110], hips: [0, 0, 0] })],
      [6, merge(TUCK, R(Object.assign({}, TUCK.rot, { thR: [-140, 0, 0], thL: [-136, 0, 0] })), { root: [0, -.62, 0, -126] })],
      [9, { rot: { thR: [-16, 0, 0], thL: [-24, 0, 0], shR: [10, 0, 0], shL: [16, 0, 0], uaR: [-128, 0, -10], uaL: [-128, 0, 10], faR: [-8, 0, 0], faL: [-8, 0, 0], spine: [-22, 0, 0], chest: [-8, 0, 0], neck: [-6, 0, 0], head: [-14, 0, 0], ftR: [10, 0, 0], ftL: [10, 0, 0] }, root: [0, -.3, 0, -58] }, { i: 'lin' }],
      [12, { rot: { thR: [-70, 0, -4], thL: [-64, 0, 4], shR: [100, 0, 0], shL: [96, 0, 0], uaR: [-80, 0, -24], uaL: [-80, 0, 24], spine: [10, 0, 0], head: [-6, 0, 0], ftR: [-20, 0, 0], ftL: [-20, 0, 0] }, root: [0, -.08, 0, -16], hips: [0, -40, 0] }],
      [14, merge(CROUCH, { root: [0, 0, 0, 0] })],
      [17, merge(CROUCH, R(Object.assign({}, CROUCH.rot, { thR: [-50, 0, -4], thL: [-46, 0, 4], shR: [80, 0, 0], shL: [74, 0, 0], ftR: [-26, 0, 0], ftL: [-24, 0, 0], spine: [12, 0, 0], head: [-6, 0, 0] })), { hips: [0, -48, 0], root: [0, 0, 0, 0] })],
      [22, merge(STAND, R(Object.assign({}, STAND.rot, { thR: [-3, 0, 0], thL: [-3, 0, 0], shR: [6, 0, 0], shL: [6, 0, 0], ftR: [-3, 0, 0], ftL: [-3, 0, 0] })), { root: [0, 0, 0, 0], feet: undefined, hips: [0, -5, 0] })],
    ],
    offsets: { head: 1, uaR: 1, uaL: 1, faR: 2, faL: 2 },
    events: [[14, 'land']],
  });

  // The finale (from the squat at beat 10.3): squat with a settle bounce, left elbow on the
  // knee, the right hand loads to the chest, sweeps out at the lens (aim), the index
  // straightens late and overshoots, taps the glass (frame ~8.4), then a moving hold.
  const SQ = (y, extra) => merge(STAND, R(Object.assign({}, STAND.rot, { hips: [8, 6, 0], spine: [12, 0, 0], chest: [-2, 8, 0], neck: [2, 0, 0], head: [-2, -4, 3], uaL: [-26, 0, -6], faL: [-50, 0, 0], hL: [0, 0, -10] }, extra || {})), { hips: [0, y, 0], feet: { R: F(-10, 0, -6, 8, -16, undefined, 16), L: F(10, 0, 6, 8, 16, undefined, 16) }, look: 1 });
  const finale = clip({
    len: 70,
    keys: [
      [0, merge(STAND, { look: 1, aim: 0, face: .15 })],
      [2, merge(SQ(-40, Object.assign({ uaR: [-14, 0, 32], faR: [-124, 0, 0], hR: [0, 0, 8] }, { fnR: [0, 0, 92], ixR: [0, 0, 70], tbR: [36, 0, 22] })), { aim: 0, face: .2 })],
      [4, merge(SQ(-74, Object.assign({ uaR: [-62, 0, 18], faR: [-58, 0, 0], hR: [0, 0, 0] }, { fnR: [0, 0, 100], ixR: [0, 0, 44], tbR: [40, 0, 25] })), { aim: .55, face: .25 })],
      [6, merge(SQ(-62, Object.assign({ uaR: [-84, 0, 8], faR: [-8, 0, 0], hR: [-10, 0, 0], chest: [-2, 12, 0] }, { fnR: [0, 0, 100], ixR: [0, 0, 16], tbR: [40, 0, 25] })), { aim: 1, face: .3 })],
      [8, merge(SQ(-63, Object.assign({ uaR: [-90, 0, 6], faR: [0, 0, 0], hR: [-14, 0, 0], chest: [-1, 15, 0], spine: [15, 0, 0] }, pointR, { ixR: [0, 0, -8] })), { aim: 1, face: .35, hips: [0, -63, 6] })],
      [11, merge(SQ(-66, Object.assign({ uaR: [-86, 0, 6], faR: [-6, 0, 0], hR: [-18, 0, 0], chest: [-2, 9, 0] }, pointR, { ixR: [0, 0, -2] })), { aim: 1, face: .4 })],
      [30, merge(SQ(-65, Object.assign({ uaR: [-86, 0, 6], faR: [-7, 0, 0], hR: [-16, 0, 0], chest: [-2, 7, 0], head: [-3, -2, 5] }, pointR)), { aim: 1, face: .55 })],
      [70, merge(SQ(-64, Object.assign({ uaR: [-85, 0, 6], faR: [-6, 0, 0], hR: [-17, 0, 0], chest: [-2, 6, 0], head: [-2, -4, 1] }, pointR)), { aim: 1, face: .6 })],
    ],
    offsets: { chest: 1, uaR: 1, faR: 1, hR: 2, ixR: 2, fnR: 1, head: 1 },
  });
  // Jump into the card: crouch and swing the arms back, explode, tuck at the apex, reach the
  // legs down and land in a soft crouch, arms forward and low for balance (the card's 'land'
  // clip starts from exactly this pose, so the hand-off is seamless).
  const LANDP = merge(STAND, R(Object.assign({}, STAND.rot, { spine: [14, 0, 0], chest: [2, 0, 0], head: [10, 0, 0], uaR: [-32, 0, -8], faR: [-40, 0, 0], uaL: [-30, 0, 8], faL: [-38, 0, 0] })), { hips: [0, -50, 2], face: .8, root: [0, 0, 0, 0] });
  const jump = clip({
    len: 19,
    keys: [
      [0, merge(SQ(-64, pointR), { aim: 0, face: .6, root: [0, 0, 0, 0] })],
      [5, merge(STAND, R(Object.assign({}, STAND.rot, { hips: [16, 0, 0], spine: [16, 0, 0], head: [-10, 0, 0], uaR: [44, 0, -8], uaL: [44, 0, 8], faR: [-20, 0, 0], faL: [-20, 0, 0] })), { hips: [0, -46, 0], face: 1, look: .6, root: [0, 0, 0, 0] })],
      [8, merge(STAND, R(Object.assign({}, STAND.rot, { hips: [-4, 0, 0], spine: [-6, 0, 0], head: [-8, 0, 0], uaR: [-150, 0, -12], uaL: [-150, 0, 12], faR: [-10, 0, 0], faL: [-10, 0, 0] })), { hips: [0, 8, 0], feet: { R: F(-4, 0, -2, 44, -8), L: F(6, 0, 4, 44, 10) }, face: 1, root: [0, .05, 0, 0] })],
      [12, { rot: { spine: [6, 0, 0], head: [-4, 0, 0], thR: [-58, 0, -4], thL: [-52, 0, 4], shR: [86, 0, 0], shL: [82, 0, 0], ftR: [-14, 0, 0], ftL: [-14, 0, 0], uaR: [-86, 0, -10], uaL: [-86, 0, 10], faR: [-30, 0, 0], faL: [-30, 0, 0] }, root: [0, .42, 0, 0] }],
      [16, { rot: { spine: [8, 0, 0], head: [4, 0, 0], thR: [-24, 0, -2], thL: [-20, 0, 2], shR: [30, 0, 0], shL: [28, 0, 0], ftR: [6, 0, 0], ftL: [6, 0, 0], uaR: [-50, 0, -10], uaL: [-48, 0, 10], faR: [-36, 0, 0], faL: [-34, 0, 0] }, root: [0, .14, 0, 0] }],
      [19, LANDP],
    ],
    offsets: { uaR: 1, uaL: 1, faR: 2, faL: 2, head: 1 },
  });

  // ── card moves ──
  const g = (spec, meta) => Object.assign(clip(spec), meta);
  const IN = 6;
  const JAB = merge(GUARD, R(Object.assign({}, GUARD.rot, { hips: [4, -28, 0], chest: [2, -16, 0], head: [8, 18, 0], uaL: [-90, 0, -4], faL: [-4, 0, 0], hL: [0, -70, 0] })), { hips: [0, -22, 8], feet: { R: F(-10, 0, -58, 14, -32), L: F(8, 0, 64, 0, 16) } });
  const CROSS_LOAD = merge(GUARD, R(Object.assign({}, GUARD.rot, { hips: [4, -32, 0], chest: [2, -12, 0], faR: [-140, 0, 0], uaR: [-34, 0, 26] })), { hips: [0, -26, -2] });
  const CROSS = merge(GUARD, R(Object.assign({}, GUARD.rot, { hips: [6, 10, 0], spine: [10, 0, 0], chest: [2, 18, 0], head: [10, -10, 0], uaR: [-90, 0, 8], faR: [-4, 0, 0], hR: [0, 70, 0], uaL: [-44, 0, -20], faL: [-128, 0, 0] })), { hips: [0, -24, 10], feet: { R: F(-6, 0, -54, 42, 18), L: F(8, 0, 52, 0, 16) } });
  const combo = g({
    len: 56,
    keys: [
      [0, STAND], [IN, GUARD],
      [8, JAB, { i: 'lin' }], [10, JAB], [14, GUARD],
      [16, merge(JAB, { hips: [0, -22, 14], feet: { R: F(-10, 0, -50, 14, -32), L: F(8, 0, 72, 0, 16) } }), { i: 'lin' }],
      [18, merge(JAB, { hips: [0, -22, 14], feet: { R: F(-10, 0, -50, 14, -32), L: F(8, 0, 72, 0, 16) } })],
      [22, merge(GUARD, { feet: { R: F(-10, 0, -46, 12, -32), L: F(8, 0, 64, 0, 16) }, hips: [0, -22, 6] })],
      [25, merge(CROSS_LOAD, { feet: { R: F(-10, 0, -46, 12, -32), L: F(8, 0, 64, 0, 16) } })],
      [29, merge(CROSS, { feet: { R: F(-6, 0, -44, 42, 18), L: F(8, 0, 64, 0, 16) } }), { i: 'lin' }],
      [31, merge(CROSS, { feet: { R: F(-6, 0, -44, 42, 18), L: F(8, 0, 64, 0, 16) } })],
      [36, merge(GUARD, { feet: { R: F(-10, 0, -50, 12, -32), L: F(8, 0, 60, 0, 16) } })],
      [46, GUARD], [56, STAND],
    ],
    offsets: { hips: 0, chest: 1, uaR: 2, uaL: 2, faR: 2, faL: 2, hR: 3, hL: 3, head: 1 },
    events: [[8, 'punch'], [16, 'punch'], [28, 'punch']],
  }, { face: -0.5, label: 'Jab · Jab · Cross', input: ['sq', 'sq', 'tri'] });
  const DIP = merge(GUARD, R(Object.assign({}, GUARD.rot, { hips: [10, -30, 0], spine: [12, 0, 8], chest: [4, -14, 0], uaR: [-12, 0, 20], faR: [-96, 0, 0], head: [10, 14, 4] })), { hips: [0, -40, 0] });
  const UPPER = merge(GUARD, R(Object.assign({}, GUARD.rot, { hips: [0, 8, 0], spine: [-6, 0, -2], chest: [-4, 24, 0], head: [-6, -6, 0], uaR: [-78, 0, 16], faR: [-104, 0, 0], hR: [0, 40, 0], uaL: [-44, 0, -20], faL: [-128, 0, 0] })), { hips: [0, 6, 6], feet: { R: F(-6, 12, -54, 36, 16), L: F(8, 10, 56, 18, 16) } });
  const uppercut = g({
    len: 48,
    keys: [
      [0, STAND], [IN, GUARD], [14, DIP], [18, merge(DIP, { hips: [0, -20, 2] }, R(Object.assign({}, DIP.rot, { chest: [0, 4, 0], uaR: [-44, 0, 18], faR: [-100, 0, 0] })))],
      [20, UPPER, { i: 'lin' }], [22, UPPER], [28, merge(GUARD, { hips: [0, -26, 0] })], [36, GUARD], [48, STAND],
    ],
    offsets: { chest: 1, uaR: 2, faR: 2, hR: 3, head: 1 },
    events: [[19, 'punch']],
  }, { face: -0.35, label: 'Rising uppercut', input: ['down', 'tri'] });
  const bob = g({
    len: 52,
    keys: [
      [0, STAND], [IN, GUARD],
      [15, merge(GUARD, R(Object.assign({}, GUARD.rot, { spine: [18, 0, 12], chest: [6, -10, 0], head: [10, 12, 6] })), { hips: [12, -36, 0] })],
      [21, merge(GUARD, R(Object.assign({}, GUARD.rot, { spine: [22, 0, 0], chest: [6, -6, 0] })), { hips: [0, -44, 2] })],
      [28, merge(GUARD, R(Object.assign({}, GUARD.rot, { spine: [14, 0, -12], chest: [4, -2, 0], head: [8, 12, -6] })), { hips: [-12, -30, 0] })],
      [38, GUARD], [52, STAND],
    ],
    offsets: { chest: 1, head: 2, uaR: 2, uaL: 2 },
  }, { face: -0.6, label: 'Bob & weave', input: ['down', 'left', 'right'] });
  const POINT_HOLD = (dy, extra) => merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-86, 0, 6], faR: [-6, 0, 0], hR: [-16, 0, 0], chest: [-2, 6, 0], head: [-6, -4, 3], neck: [-2, 0, 0] }, pointR, extra || {})), { hips: [-3, dy, 0], aim: 1, look: 1 });
  const point = g({
    len: 58,
    keys: [
      [0, STAND],
      [6, merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-14, 0, 34], faR: [-126, 0, 0], chest: [-4, -6, 0], head: [2, 0, 0], fnR: [0, 0, 92], ixR: [0, 0, 72], tbR: [36, 0, 22] })), { hips: [-6, -8, -4], aim: 0, look: 1, face: .2 })],
      [10, merge(POINT_HOLD(-6, { faR: [-40, 0, 0], ixR: [0, 0, 40] }), { aim: .7, face: .4 })],
      [12, merge(POINT_HOLD(-5, { ixR: [0, 0, 12] }), { face: .55 })],
      [14, merge(POINT_HOLD(-5, { ixR: [0, 0, -9], uaR: [-90, 0, 6] }), { face: .7 })],
      [17, POINT_HOLD(-5)],
      [26, merge(POINT_HOLD(-5, { head: [2, -4, 4], neck: [3, 0, 0] }), { face: .9 })],
      [34, POINT_HOLD(-5, { head: [-8, -2, 2] })],
      [46, POINT_HOLD(-6, { chest: [-2, 8, 0] })],
      [58, STAND],
    ],
    offsets: { chest: 1, uaR: 1, faR: 1, hR: 2, ixR: 2, head: 1 },
  }, { face: 0, label: 'Yo, you', input: ['tri'] });
  const smile = g({
    len: 52,
    keys: [
      [0, merge(STAND, { look: 1 })],
      [8, merge(STAND, R(Object.assign({}, STAND.rot, { head: [-8, 0, 4], neck: [-3, 0, 0], chest: [-2, 0, 0] })), { look: 1, face: 1 })],
      [20, merge(STAND, R(Object.assign({}, STAND.rot, { head: [10, 0, 3], neck: [4, 0, 0] })), { look: 1, face: 1 })],
      [30, merge(STAND, R(Object.assign({}, STAND.rot, { head: [-6, 0, 5], neck: [-2, 0, 0] })), { look: 1, face: 1 })],
      [42, merge(STAND, { look: 1, face: .7 })], [52, STAND],
    ],
    offsets: { head: 1, neck: 1 },
  }, { face: 0, label: 'Grin', input: ['ci'] });
  const THATS = (extra) => merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-20, 64, 18], faR: [-112, 0, 0], hR: [0, -20, -10], chest: [-2, -10, 0], head: [-4, 6, 8], neck: [-2, 0, 0] }, thumbR, extra || {})), { look: 1, face: 1 });
  const thatsMe = g({
    len: 58,
    keys: [
      [0, STAND],
      [7, merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-34, 40, 18], faR: [-96, 0, 0] }, thumbR)), { face: .5, look: 1 })],
      [11, THATS({ uaR: [-22, 60, 21] })],
      [13, THATS({ uaR: [-18, 67, 17] })],
      [16, THATS({ uaR: [-20, 64, 19], head: [6, 6, 8] })],
      [21, THATS({ head: [-4, 6, 8] })],
      [42, THATS({ head: [-3, 4, 6], chest: [-2, -8, 0] })],
      [58, STAND],
    ],
    offsets: { chest: 1, uaR: 1, faR: 2, hR: 3, head: 2 },
  }, { face: 0, label: "That's me", input: ['ci', 'ci'] });
  const BECK = (curl) => merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-58, 0, 14], faR: [-48, 70, 0], hR: [0, 0, 0], head: [-6, 0, 6], chest: [-2, 6, 0], fnR: [0, 0, curl], ixR: [0, 0, curl], tbR: [10, 0, 0] })), { look: 1, face: .5 });
  const beckon = g({
    len: 48,
    keys: [[0, STAND], [9, BECK(8)], [14, BECK(86)], [19, BECK(8)], [24, BECK(86)], [29, BECK(8)], [38, BECK(10)], [48, STAND]],
    offsets: { uaR: 1, faR: 2, fnR: 1, ixR: 1, head: 1 },
  }, { face: 0, label: 'Come here', input: ['right', 'ci'] });
  const ROLL = (s, y) => merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [s > 0 ? 14 : -10, 0, -6], uaL: [s > 0 ? -10 : 14, 0, 6], chest: [0, 8 * s, 2 * s], neck: [0, 0, 10 * s], head: [0, 4 * s, 8 * s], hips: [0, -4 * s, -2 * s] })), { hips: [4 * s, y, 0], look: .6 });
  const roll = g({
    len: 56,
    keys: [[0, STAND], [10, ROLL(1, -8)], [20, ROLL(-1, -4)], [30, ROLL(1, -8)], [40, add(ROLL(-1, -4), R({ head: [6, 0, 0] }))], [56, STAND]],
    offsets: { chest: 1, uaR: 2, uaL: 2, neck: 2, head: 3 },
  }, { face: null, label: 'Shoulder roll', input: ['left', 'right'] });
  const PUMP = merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-40, 0, -34], faR: [-122, 0, 0], chest: [-2, 10, 0], head: [-4, 0, 0], spine: [2, 0, 0] }, fistR)), { face: .9, look: .8 });
  const PUMPD = merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-14, 0, -24], faR: [-98, 0, 0], chest: [4, 12, 0], head: [12, 0, 0], spine: [10, 0, 0] }, fistR)), { hips: [-4, -16, 0], face: 1, look: .5 });
  const fistPump = g({
    len: 46,
    keys: [[0, STAND], [5, PUMP], [9, PUMPD, { i: 'lin' }], [12, PUMP], [16, PUMPD, { i: 'lin' }], [20, PUMP], [32, PUMP], [46, STAND]],
    offsets: { chest: 1, uaR: 1, faR: 2, head: 1 },
    events: [[9, 'punch']],
  }, { face: 0, label: 'Fist pump', input: ['up', 'x'] });
  const RAISE = (dy) => merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-170, 0, -20], uaL: [-170, 0, 20], faR: [-12, 0, 0], faL: [-12, 0, 0], head: [-14, 0, 0], chest: [-6, 0, 0] }, fistR, fistL)), { hips: [0, dy, 0], face: 1, look: .7 });
  const HOP = dy => ({ feet: { R: F(-4, dy, -2, dy > 0 ? 30 : 0, -8), L: F(6, dy, 4, dy > 0 ? 30 : 0, 10) } });
  const celebrate = g({
    len: 60,
    keys: [[0, STAND], [8, merge(RAISE(-14), HOP(0))], [14, merge(RAISE(14), HOP(20))], [19, merge(RAISE(-18), HOP(0))], [26, merge(RAISE(14), HOP(20))], [31, merge(RAISE(-16), HOP(0))], [46, merge(RAISE(-6), HOP(0))], [60, STAND]],
    offsets: { uaR: 1, uaL: 1, faR: 2, faL: 2, head: 1 },
  }, { face: 0, label: 'Victory', input: ['up', 'up', 'x'] });
  const FLEX = s => merge(STAND, R(Object.assign({}, STAND.rot, { uaR: [-6, 0, -82 - s * 4], uaL: [-6, 0, 82 + s * 4], faR: [-112 - s * 6, 0, 0], faL: [-112 - s * 6, 0, 0], chest: [-6 - s * 2, 0, 0], head: [-6, 0, 0] }, fistR, fistL)), { hips: [0, -10, 0], face: 1, look: 1 });
  const flex = g({
    len: 54,
    keys: [[0, STAND], [8, FLEX(0)], [14, FLEX(1)], [18, FLEX(0)], [23, FLEX(1)], [36, FLEX(.6)], [54, STAND]],
    offsets: { uaR: 1, uaL: 1, faR: 2, faL: 2, chest: 1 },
  }, { face: 0, label: 'Flex', input: ['x', 'tri'] });
  // Landing in the card (after the jump): knees absorb with a one-frame squash, the arms
  // settle from forward-and-low, the head dips then lifts to you with a smile.
  const land = g({
    len: 28,
    keys: [
      [0, LANDP],
      [3, merge(LANDP, R(Object.assign({}, LANDP.rot, { spine: [18, 0, 0], head: [14, 0, 0], uaR: [-26, 0, -8], uaL: [-24, 0, 8] })), { hips: [0, -56, 3] })],
      [9, merge(STAND, R(Object.assign({}, STAND.rot, { spine: [6, 0, 0], head: [2, 0, 0], uaR: [-10, 0, -6], faR: [-24, 0, 0], uaL: [-9, 0, 6], faL: [-22, 0, 0] })), { hips: [0, -18, 1], face: .9 })],
      [14, merge(STAND, R(Object.assign({}, STAND.rot, { head: [-4, 0, 0] })), { hips: [-5, 0, 0], face: .9 })],
      [19, merge(STAND, R(Object.assign({}, STAND.rot, { head: [6, 0, 0] })), { face: .7 })],
      [28, STAND],
    ],
    offsets: { head: 1, uaR: 2, uaL: 2, faR: 3, faL: 3, spine: 1 },
  }, { face: 0, blendIn: .01 });

  // A prayer checked: a slow, respectful nod with a soft smile; hands stay at rest.
  const NOD = (h, n) => merge(STAND, R(Object.assign({}, STAND.rot, { head: [h, 0, 0], neck: [n, 0, 0], chest: [1, 0, 0] })), { look: 1, face: .35 });
  const nod = g({
    len: 50,
    keys: [[0, STAND], [12, NOD(15, 5)], [22, NOD(16, 6)], [34, NOD(-2, -1)], [50, STAND]],
    offsets: { head: 1, neck: 1 },
  }, { face: 0, label: 'Nod', input: ['down'] });
  const G = { combo, uppercut, bob, point, smile, thatsMe, beckon, roll, fistPump, celebrate, flex, hydrated: flex, land, nod };
  const AUTO = ['combo', 'uppercut', 'point', 'smile', 'thatsMe', 'bob', 'roll', 'beckon'];
  const MOVES = ['combo', 'uppercut', 'bob', 'point', 'thatsMe', 'smile', 'beckon', 'roll', 'fistPump', 'flex', 'celebrate'];

  // ── locomotion settings for the footstep planner ──
  const LOCO = {
    run: {
      // Contact length is what a short leg can reach (~0.46 m of ball travel), so duty falls with stride.
      stride: v => clamp(.26 + .17 * v, .26, 1.5), duty: v => clamp(.46 / (2 * clamp(.26 + .17 * v, .26, 1.5)), .19, .62), lift: v => .05 + .052 * v, ahead: v => -.05 * clamp(v / 4), minRate: 1.8,
      stance: prof([[0, -6], [.2, 0], [.55, 10], [1, 52]]), swing: prof([[0, 52], [.25, 74], [.6, 24], [.85, 2], [1, -6]]),
      // Heel kicks up behind first (slow forward progress), then the knee drives through and the foot reaches.
      arc: prof([[0, 0], [.3, 1], [.6, .88], [.84, .3], [1, 0]]), swingEase: prof([[0, 0], [.22, .04], [.6, .92], [.82, 1.18], [1, 1]]),
    },
    walk: {
      stride: v => clamp(.28 + .2 * v, .28, .75), duty: () => .6, lift: () => .065, ahead: 0, minRate: 1.5,
      stance: prof([[0, -14], [.18, 0], [.72, 2], [1, 32]]), swing: prof([[0, 32], [.3, 14], [.72, -6], [1, -14]]),
      arc: prof([[0, 0], [.35, 1], [.7, .6], [1, 0]]), swingEase: prof([[0, 0], [.3, .2], [.75, .9], [1, 1]]),
    },
    drag: {
      stride: () => .3, duty: () => .72, lift: () => .05, ahead: .0, minRate: 2.2, turn: .2,
      stance: prof([[0, 6], [.25, 0], [.8, 0], [1, 18]]), swing: prof([[0, 18], [.5, 6], [1, 6]]),
      arc: prof([[0, 0], [.4, 1], [1, 0]]), swingEase: prof([[0, 0], [.5, .55], [1, 1]]),
    },
  };

  window.IshClips = { F, STAND, GUARD, SET, LEAN, IDLE, glance, runBody, walkBody, dragBody, heave, fall, kip, finale, jump, G, AUTO, MOVES, LOCO, hands: { relaxR, relaxL, fistR, fistL, pointR, thumbR, looseR, looseL } };
})();
