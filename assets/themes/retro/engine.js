/* Retro mockup: a tiny PS2-style WebGL renderer. No libraries.
   - PS2 line count: at most 448 lines (ps2Size), upscaled smoothly by the browser.
   - One skinned shader (2 bones per vertex) that textures the model by projecting the
     four orthographic card views back onto it (see ish.js), Gouraud-ish light, 32-bit colour.
   - v4: PS2 video out (setPost/present): flicker filter, composite softness, highlight glow.
     The old 16-bit ordered dither is gone: that was a PS1 trait, not a PS2 one.
   - v2: body parts read a hand-free copy of the side views, modeled hands are flat skin,
     and a "PS2 after dark" grade: violet shadows, pink rim light, purple fog.
   - v3: the head reads its own baked atlas (face.js) by angle around the head axis, so
     there is exactly one face at every yaw; it keeps the rim soft.
     A second atlas (the smile) cross-fades in with setFace(). Quaternion helpers. */
(function () {
  'use strict';

  // ── mat4 (column-major, WebGL order) ──────────────────────────────────────
  const m4 = {
    id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    T(x, y, z) { const o = m4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
    S(x, y = x, z = x) { const o = m4.id(); o[0] = x; o[5] = y; o[10] = z; return o; },
    rx(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.id(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
    ry(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.id(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
    rz(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.id(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
    ortho(l, r, b, t, n, f) {
      const o = m4.id(); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); return o;
    },
    persp(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far), o = new Float32Array(16);
      o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
      return o;
    },
    lookAt(e, t, u = [0, 1, 0]) {
      let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
      let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
      l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
    },
    apply(m, p) {
      const x = p[0], y = p[1], z = p[2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w];
    },
  };

  // ── quaternions [x, y, z, w]; Euler order matches the rig: R = Ry · Rx · Rz ──
  const quat = {
    id: () => [0, 0, 0, 1],
    mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; },
    conj: a => [-a[0], -a[1], -a[2], a[3]],
    axis(ax, ay, az, rad) { const s = Math.sin(rad / 2); return [ax * s, ay * s, az * s, Math.cos(rad / 2)]; },
    euler(rx, ry, rz) { // degrees
      const D = Math.PI / 360, cx = Math.cos(rx * D), sx = Math.sin(rx * D), cy = Math.cos(ry * D), sy = Math.sin(ry * D), cz = Math.cos(rz * D), sz = Math.sin(rz * D);
      // qy · qx · qz
      const a = [cy * sx, sy * cx, -sy * sx, cy * cx];
      return [a[0] * cz + a[1] * sz, a[1] * cz - a[0] * sz, a[3] * sz + a[2] * cz, a[3] * cz - a[2] * sz];
    },
    norm(a) { const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; },
    slerp(a, b, t) {
      let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
      if (d < 0) { d = -d; s = -1; }
      if (d > 0.9995) return quat.norm([a[0] + (s * b[0] - a[0]) * t, a[1] + (s * b[1] - a[1]) * t, a[2] + (s * b[2] - a[2]) * t, a[3] + (s * b[3] - a[3]) * t]);
      const th = Math.acos(d), sn = Math.sin(th), wa = Math.sin((1 - t) * th) / sn, wb = s * Math.sin(t * th) / sn;
      return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb, a[3] * wa + b[3] * wb];
    },
    rot(q, v) { // rotate vector
      const [x, y, z, w] = q, ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
      return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
    },
    // Rotation taking unit vector a to unit vector b (shortest arc).
    fromTo(a, b) {
      const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      if (d < -0.99999) { let ax = [0, -a[2], a[1]]; if (Math.hypot(...ax) < 1e-3) ax = [-a[2], 0, a[0]]; const l = Math.hypot(...ax); return [ax[0] / l, ax[1] / l, ax[2] / l, 0]; }
      return quat.norm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d]);
    },
    // From an orthonormal 3×3 given as columns X, Y, Z.
    basis(X, Y, Z) {
      const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2], tr = m00 + m11 + m22;
      let q;
      if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
      else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
      else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
      else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
      return quat.norm(q);
    },
    mat(q) { // → column-major mat4 (new array)
      const [x, y, z, w] = q, o = new Float32Array(16);
      o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y + z * w); o[2] = 2 * (x * z - y * w);
      o[4] = 2 * (x * y - z * w); o[5] = 1 - 2 * (x * x + z * z); o[6] = 2 * (y * z + x * w);
      o[8] = 2 * (x * z + y * w); o[9] = 2 * (y * z - x * w); o[10] = 1 - 2 * (x * x + y * y); o[15] = 1;
      return o;
    },
    // Rotation part of a column-major mat4 → quaternion.
    ofMat(m) { const n = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }; return quat.basis(n([m[0], m[1], m[2]]), n([m[4], m[5], m[6]]), n([m[8], m[9], m[10]])); },
  };

  // World point → pixel position on a W×H surface (y down). Returns null when behind the camera.
  function project(vp, p, W, H) {
    const x = p[0], y = p[1], z = p[2];
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (cw <= 0.01) return null;
    const cx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw;
    const cy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw;
    return [(cx * 0.5 + 0.5) * W, (1 - (cy * 0.5 + 0.5)) * H, cw];
  }

  const VS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aBone; attribute float aW; attribute float aKind; attribute vec3 aAxis; attribute vec3 aSmile;
uniform mat4 uBones[26]; uniform mat4 uModel; uniform mat4 uVP; uniform float uSmileK;
varying vec3 vBind; varying vec3 vBindN; varying vec3 vN; varying float vKind; varying float vDepth; varying vec3 vAxis;
void main(){
  vAxis=aAxis;
  mat4 A=uBones[int(aBone.x+.5)]; mat4 B=uBones[int(aBone.y+.5)];
  vec3 P0=aPos+aSmile*uSmileK; // the smile shape moves the surface; the paint stays on it (vBind)
  vec4 p=mix(A*vec4(P0,1.),B*vec4(P0,1.),aW);
  vec3 n=mix((A*vec4(aNrm,0.)).xyz,(B*vec4(aNrm,0.)).xyz,aW);
  vN=normalize((uModel*vec4(n,0.)).xyz); vBind=aPos; vBindN=aNrm; vKind=aKind;
  gl_Position=uVP*(uModel*p); vDepth=gl_Position.w;
}`;

  const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTex; uniform sampler2D uTexB; uniform vec2 uTexSize; uniform vec4 uCx; uniform float uBase;
uniform vec3 uLight; uniform float uSharp; uniform vec3 uFlash; uniform vec3 uSkin;
uniform vec3 uShadow; uniform vec3 uRim; uniform vec4 uFog; uniform vec2 uFogRange;
uniform sampler2D uHead; uniform sampler2D uHead2; uniform float uFace; uniform vec2 uHeadV; uniform float uHasHead;
uniform vec4 uEye0; uniform vec4 uEye1; uniform vec3 uLid0; uniform vec3 uLid1; uniform vec2 uGaze; uniform float uBlink;
uniform vec4 uMouthR; uniform float uMouth;
uniform sampler2D uMouthTex; uniform vec4 uMouthBox; uniform vec4 uMouthTS; uniform vec3 uVis; uniform float uVisOn; uniform float uMouthCols;
varying vec3 vBind; varying vec3 vBindN; varying vec3 vN; varying float vKind; varying float vDepth; varying vec3 vAxis;
vec4 S(vec2 px){return texture2D(uTex,px/uTexSize);}
vec4 SB(vec2 px){return texture2D(uTexB,px/uTexSize);}
void main(){
  vec3 n=normalize(vBindN); float v=uBase-vBind.y;
  vec3 col; bool head=vKind>2.5&&uHasHead>.5; float pf=0.;
  if(head){
    // Angle around the head's own axis → baked atlas (u wraps at the back of the head).
    float th=atan(vBind.x-vAxis.x,vBind.z-vAxis.z);
    vec2 uv=vec2(th/6.2831853+.5,(v-uHeadV.x)/(uHeadV.y-uHeadV.x));
    // Eyes: gaze slides the painted eye inside its opening. A blink slides his own upper lid down
    // over it: the painted lash line (the opening's top edge) rides 1:1 on the lid's edge, and the
    // lid skin above it (LID half-heights) stretches down behind it, seamless with the skin above. LID .6: his brows sit close, a taller band drags them in (lab ?blink: lid/skin .88; 1.6 gave .52).
    // (Round 8c: the lid was one flat colour, which read as a dark smear under the after-dark grade.)
    const float LID=.6,LASH=.35;
    float lash=0.,lidOn=0.; vec2 luv=uv;
    for(int i=0;i<2;i++){
      vec4 E=i==0?uEye0:uEye1;
      vec2 d=(uv-E.xy)/E.zw; float m=dot(d,d);
      if(m<1.)uv-=uGaze*E.zw*vec2(.2,.12)*smoothstep(.75,.1,m*1.15);
      if(uBlink>.02&&abs(d.x)<1.){
        float hh=sqrt(max(0.,1.-d.x*d.x)),line=-hh+uBlink*2.*hh,top=-hh-LID,e=line-d.y;
        if(d.y>top&&e>0.){lidOn=1.;
          float sy=e<LASH?-hh-e:top+(d.y-top)*(LID-LASH)/max(.001,line-LASH-top);
          luv=E.xy+vec2(d.x,sy)*E.zw;}
        else if(m<1.&&e<=0.)lash=max(lash,(1.-smoothstep(0.,.35,-e))*min(1.,uBlink*3.));
      }
    }
    if(lidOn>0.)uv=luv;
    vec3 h0=texture2D(uHead,uv).rgb; col=mix(h0,texture2D(uHead2,uv).rgb,uFace);
    // Mouth shapes (Ali's own, baked by face.js on the atlas grid): two shapes blended, added as a
    // difference over the painted head, so the smile still blends in and outside the cut-out nothing moves.
    if(uVisOn>.001){
      vec2 q=uv*uMouthTS.zw-uMouthBox.xy;
      if(q.x>1.&&q.y>1.&&q.x<uMouthBox.z-1.&&q.y<uMouthBox.w-1.){ // a texel in from the edge: no bleed between tiles
        vec2 ca=vec2(mod(uVis.x,uMouthCols),floor(uVis.x/uMouthCols+.01)),cb=vec2(mod(uVis.y,uMouthCols),floor(uVis.y/uMouthCols+.01));
        vec3 ta=texture2D(uMouthTex,(ca*uMouthBox.zw+q)/uMouthTS.xy).rgb,tb=texture2D(uMouthTex,(cb*uMouthBox.zw+q)/uMouthTS.xy).rgb;
        col+=(mix(ta,tb,uVis.z)-h0)*uVisOn;
      }
    }
    col*=1.-.3*lash; // a soft shadow under the lid's edge
    // Mouth: when the jaw opens, the line between the lips opens into shadow.
    if(uMouth>.01&&uVisOn<.999){ // the shapes paint their own inside
      // Talking opens the middle of the lips, not corner to corner: the opening is ~60% of the
      // mouth's width, with a hint of upper teeth along its top edge.
      vec2 d=(uv-uMouthR.xy)/vec2(uMouthR.z*.6,uMouthR.w*(1.+2.*uMouth));
      d.y-=.3; float m=dot(d,d), open=uMouth*(1.-smoothstep(.4,1.,m));
      vec3 inner=mix(vec3(.2,.07,.08),vec3(.78,.72,.66),.55*smoothstep(-.15,-.75,d.y)*step(.35,uMouth));
      col=mix(col,inner,.9*open*(1.-uVisOn));
    }
  }
  else if(vKind>1.5&&vKind<2.5){ col=uSkin; }
  else {
    vec2 pF=vec2(uCx.x+vBind.x,v), pB=vec2(uCx.y-vBind.x,v); // body parts read the hand-free copy in all four views
    vec4 cF=vKind<.5?SB(pF):S(pF), cB=vKind<.5?SB(pB):S(pB);
    vec2 pL=vec2(uCx.z-vBind.z,v), pR=vec2(uCx.w+vBind.z,v);
    vec4 cL=vKind<.5?SB(pL):S(pL), cR=vKind<.5?SB(pR):S(pR);
    float wF=pow(max(n.z,0.),uSharp)*(.12+cF.a), wB=pow(max(-n.z,0.),uSharp)*(.12+cB.a);
    float wL=pow(max(n.x,0.),uSharp)*(.12+cL.a), wR=pow(max(-n.x,0.),uSharp)*(.12+cR.a);
    float s=wF+wB+wL+wR;
    col=s>.0005?(cF.rgb*wF+cB.rgb*wB+cL.rgb*wL+cR.rgb*wR)/s:(cF.rgb+cB.rgb+cL.rgb+cR.rgb)*.25;
    // The top of the torso under the chin reads the card's brightly lit neck: put that skin in the
    // chin's shadow (skin only: blue well above a third of red; the yellow collar keeps its light).
    float sk=smoothstep(.38,.5,col.b/max(col.r,.01))*(1.-smoothstep(218.,232.,v));
    col*=mix(vec3(1.),vec3(.7,.64,.64),sk);
    // A6: the puffer is the only yellow on him (the jacket is open over skin): R and G well above B,
    // jacket and sleeve rows only (not the jeans or the white sneakers).
    pf=smoothstep(.16,.34,min(col.r,col.g)-col.b)*(1.-smoothstep(446.,456.,v));
  }
  vec3 N=normalize(vN);
  float l=max(dot(N,normalize(uLight)),0.);
  float rim=pow(1.-abs(N.z),3.);
  if(head){
    // The painting already carries its own shading: light it gently, keep the rim faint.
    col*=.86+.22*l;
    col=mix(col*mix(uShadow,vec3(1.),.55),col,smoothstep(.0,.6,l));
    col+=rim*uRim*.3;
    col=mix(col,uFog.rgb,clamp((vDepth-uFogRange.x)/(uFogRange.y-uFogRange.x),0.,1.)*uFog.a);
    col+=uFlash;
    gl_FragColor=vec4(clamp(col,0.,1.),1.);
    return;
  }
  col*=.70+.46*l;
  col=mix(col*uShadow,col,smoothstep(.05,.75,l));
  col+=rim*uRim;
  if(pf>.001){ // A6: nylon sheen, a sphere-map read: the key light's soft highlight plus the sky band, ≤ +12% luminance
    vec3 Rf=reflect(vec3(0.,0.,-1.),N);
    float sh=.75*pow(max(dot(Rf,normalize(uLight)),0.),10.)+.35*smoothstep(.45,.95,Rf.y);
    col*=1.+.12*pf*min(sh,1.);
  }
  col=mix(col,uFog.rgb,clamp((vDepth-uFogRange.x)/(uFogRange.y-uFogRange.x),0.,1.)*uFog.a);
  col+=uFlash;
  gl_FragColor=vec4(clamp(col,0.,1.),1.);
}`;

  function createRenderer(canvas, model) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, depth: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL unavailable');
    // The canvas's height on screen (CSS px), given by size(). present() needs it every frame; reading
    // canvas.clientHeight there forced a full-page style + layout per frame (the iPhone lag, Dec 2026).
    let cssH = 0;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const U = n => gl.getUniformLocation(prog, n);
    const u = { bones: U('uBones'), model: U('uModel'), vp: U('uVP'), tex: U('uTex'), texB: U('uTexB'), texSize: U('uTexSize'), cx: U('uCx'), base: U('uBase'), light: U('uLight'), sharp: U('uSharp'), flash: U('uFlash'),
      skin: U('uSkin'), shadow: U('uShadow'), rim: U('uRim'), fog: U('uFog'), fogRange: U('uFogRange'),
      head: U('uHead'), head2: U('uHead2'), face: U('uFace'), headV: U('uHeadV'), hasHead: U('uHasHead'), smileK: U('uSmileK'),
      eye0: U('uEye0'), eye1: U('uEye1'), lid0: U('uLid0'), lid1: U('uLid1'), gaze: U('uGaze'), blink: U('uBlink'), mouthR: U('uMouthR'), mouth: U('uMouth'),
      mouthTex: U('uMouthTex'), mouthBox: U('uMouthBox'), mouthTS: U('uMouthTS'), vis: U('uVis'), visOn: U('uVisOn'), mouthCols: U('uMouthCols') };
    const attr = (name, data, size) => {
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr('aPos', model.pos, 3); attr('aNrm', model.nrm, 3); attr('aBone', model.bone, 2); attr('aW', model.w, 1); attr('aKind', model.kind, 1); attr('aAxis', model.axis, 3);
    attr('aSmile', model.smile || new Float32Array(model.pos.length), 3);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.idx, gl.STATIC_DRAW);

    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const upload = (unit, data) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, model.atlas.W, model.atlas.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    upload(0, model.atlas.rgba); upload(1, model.atlas.body);
    gl.uniform1i(u.tex, 0); gl.uniform1i(u.texB, 1);
    // Head atlases (POT, u repeats around the head). Without them the head falls back to the card views.
    const H = model.head;
    const upHead = (unit, data) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, H.W, H.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    if (H) { upHead(2, H.rgba); upHead(3, H.smile || H.rgba); gl.uniform2f(u.headV, H.v0, H.v1); }
    const far = [-9, -9, .01, .01];
    gl.uniform4fv(u.eye0, H && H.eyes ? H.eyes[0] : far); gl.uniform4fv(u.eye1, H && H.eyes ? H.eyes[1] : far);
    gl.uniform3fv(u.lid0, H && H.lids ? H.lids[0] : [.7, .5, .4]); gl.uniform3fv(u.lid1, H && H.lids ? H.lids[1] : [.7, .5, .4]);
    gl.uniform4fv(u.mouthR, H && H.mouth ? H.mouth : far); gl.uniform2f(u.gaze, 0, 0); gl.uniform1f(u.blink, 0); gl.uniform1f(u.mouth, 0); gl.uniform1f(u.smileK, 0);
    // Mouth shapes on unit 7 (4–6 are the video-out targets). NPOT: clamp, no mips.
    const MO = H && H.mouths;
    if (MO) {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MO.W, MO.H, 0, gl.RGBA, gl.UNSIGNED_BYTE, MO.rgba);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.mouthTex, 7); gl.uniform4fv(u.mouthBox, MO.box); gl.uniform4f(u.mouthTS, MO.W, MO.H, H.W, H.H); gl.uniform1f(u.mouthCols, MO.cols || 3);
    }
    gl.uniform3f(u.vis, 0, 0, 0); gl.uniform1f(u.visOn, 0);
    gl.uniform1i(u.head, 2); gl.uniform1i(u.head2, 3); gl.uniform1f(u.hasHead, H ? 1 : 0); gl.uniform1f(u.face, 0);
    gl.uniform3fv(u.skin, model.skinTone);
    gl.uniform2f(u.texSize, model.atlas.W, model.atlas.H);
    const C = model.card;
    gl.uniform4f(u.cx, C.front.cx, C.back.cx, C.left.cx, C.right.cx);
    gl.uniform1f(u.base, C.base);
    gl.uniform3f(u.light, -0.45, 0.8, 0.75);
    gl.uniform1f(u.sharp, 4);
    gl.uniform3f(u.flash, 0, 0, 0);
    // Look: neutral until setLook() (the lab compares against the card unchanged).
    const look = { shadow: [1, 1, 1], rim: [0, 0, 0], fog: [0, 0, 0, 0], fogRange: [1, 2] };
    const applyLook = () => { gl.useProgram(prog); gl.uniform3fv(u.shadow, look.shadow); gl.uniform3fv(u.rim, look.rim); gl.uniform4fv(u.fog, look.fog); gl.uniform2fv(u.fogRange, look.fogRange); };
    applyLook();
    gl.enable(gl.DEPTH_TEST);
    const count = model.idx.length;
    // ── PS2 video out ──
    // With post on, the scene renders into a frame buffer and present() does what the PS2's own
    // output did on a TV: the flicker filter (a vertical 1-2-1 blend that tamed interlace flicker
    // and softened every edge), a little composite softness along the line, and the era's glow
    // on highlights (bright-pass, blurred at quarter size, added on top). Premultiplied alpha all
    // the way, so the figure keeps a soft edge over whatever is behind the canvas.
    const PP = { on: false, flicker: .85, soft: .45, thr: .66, glow: .42, spill: 0 }, used = [];
    for (const n of ['aPos', 'aNrm', 'aBone', 'aW', 'aKind', 'aAxis', 'aSmile']) used.push(gl.getAttribLocation(prog, n));
    const PL = Math.max(...used) + 1; // the quad's attribute slot: one the scene program never reads
    const ppProg = (fs) => {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 aP;varying vec2 vUv;void main(){vUv=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}'));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 vUv;uniform sampler2D uSrc;uniform vec2 uPx;' + fs));
      gl.bindAttribLocation(p, PL, 'aP'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const loc = {}; for (const n of ['uSrc', 'uPx', 'uThr', 'uDir', 'uGlow', 'uFlick', 'uSoft', 'uGlowK', 'uSpill']) loc[n] = gl.getUniformLocation(p, n);
      return { p, loc };
    };
    let pp = null; // built on first use
    const buildPP = () => {
      const bright = ppProg('uniform float uThr;void main(){vec3 c=.25*(texture2D(uSrc,vUv+uPx*vec2(-1.,-1.)).rgb+texture2D(uSrc,vUv+uPx*vec2(1.,-1.)).rgb+texture2D(uSrc,vUv+uPx*vec2(-1.,1.)).rgb+texture2D(uSrc,vUv+uPx).rgb);float l=dot(c,vec3(.299,.587,.114));gl_FragColor=vec4(c*smoothstep(uThr,uThr+.3,l),1.);}');
      const blur = ppProg('uniform vec2 uDir;void main(){vec2 d=uDir*uPx;vec3 c=texture2D(uSrc,vUv).rgb*.227;c+=(texture2D(uSrc,vUv+d).rgb+texture2D(uSrc,vUv-d).rgb)*.1946;c+=(texture2D(uSrc,vUv+2.*d).rgb+texture2D(uSrc,vUv-2.*d).rgb)*.1216;c+=(texture2D(uSrc,vUv+3.*d).rgb+texture2D(uSrc,vUv-3.*d).rgb)*.054;c+=(texture2D(uSrc,vUv+4.*d).rgb+texture2D(uSrc,vUv-4.*d).rgb)*.0162;gl_FragColor=vec4(c,1.);}');
      const out = ppProg('uniform sampler2D uGlow;uniform float uFlick,uSoft,uGlowK,uSpill;void main(){vec4 c=texture2D(uSrc,vUv);vec4 n=texture2D(uSrc,vUv+vec2(0.,uPx.y)),s=texture2D(uSrc,vUv-vec2(0.,uPx.y));c=mix(c,.25*(n+s)+.5*c,uFlick);vec4 w=texture2D(uSrc,vUv-vec2(uPx.x*.6,0.)),e=texture2D(uSrc,vUv+vec2(uPx.x*.6,0.));c=mix(c,.25*(w+e)+.5*c,uSoft);vec3 g=texture2D(uGlow,vUv).rgb*uGlowK;float o=max(texture2D(uSrc,vUv).a,max(max(texture2D(uSrc,vUv+vec2(uPx.x*1.5,0.)).a,texture2D(uSrc,vUv-vec2(uPx.x*1.5,0.)).a),max(texture2D(uSrc,vUv+vec2(0.,uPx.y*1.5)).a,texture2D(uSrc,vUv-vec2(0.,uPx.y*1.5)).a)));g*=max(o,uSpill);c.rgb=min(c.rgb+g,vec3(1.));c.a=max(c.a,max(c.r,max(c.g,c.b))*step(.002,g.r+g.g+g.b));gl_FragColor=c;}');
      const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      return { bright, blur, out, quad, T: null };
    };
    // The glow lights him but never the page: it is weighted by his outline grown ~1.5 lines (the
    // largest scene alpha of five taps), so white sneakers no longer leave a see-through ghost shoe.
    // A colour target (texture on unit 4–6, never one the scene samples) with an optional depth buffer.
    const target = (w, h, depth, unit) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      let rb = null;
      if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
      return { t, f, rb, w, h, unit };
    };
    const drop = T => { if (!T) return; for (const x of T) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); if (x.rb) gl.deleteRenderbuffer(x.rb); } };
    const targets = () => {
      const w = canvas.width, h = canvas.height;
      if (pp.T && pp.T[0].w === w && pp.T[0].h === h) return pp.T;
      drop(pp.T); const sw = Math.max(1, Math.ceil(w / 4)), shh = Math.max(1, Math.ceil(h / 4));
      pp.T = [target(w, h, true, 4), target(sw, shh, false, 5), target(sw, shh, false, 6)];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
      return pp.T;
    };
    const pass = (P, dst, src, set) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : canvas.width, dst ? dst.h : canvas.height);
      gl.useProgram(P.p); gl.uniform1i(P.loc.uSrc, src.unit); gl.uniform2f(P.loc.uPx, 1 / src.w, 1 / src.h); if (set) set(P.loc);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    function present() {
      if (!PP.on || !pp || !pp.T) return;
      const [S, A, B] = pp.T;
      // The filters work in internal lines; the browser then scales those up. Keep the softness they
      // add on screen about the same (≈1.8 device px), so a full-screen 448-line picture (5–6× on a
      // phone) is not smeared while the card (≈1.7×) gets the full TV filter.
      if (!cssH) cssH = canvas.clientHeight; // once, for a caller that never passes it
      const up = (cssH || canvas.height) * (window.devicePixelRatio || 1) / canvas.height, k = Math.min(1, 1.8 / Math.max(up, 1e-3));
      gl.disable(gl.DEPTH_TEST);
      gl.bindBuffer(gl.ARRAY_BUFFER, pp.quad); gl.enableVertexAttribArray(PL); gl.vertexAttribPointer(PL, 2, gl.FLOAT, false, 0, 0);
      pass(pp.bright, A, S, L => gl.uniform1f(L.uThr, PP.thr));
      pass(pp.blur, B, A, L => gl.uniform2f(L.uDir, 1, 0));
      pass(pp.blur, A, B, L => gl.uniform2f(L.uDir, 0, 1));
      pass(pp.out, null, S, L => { gl.uniform1i(L.uGlow, A.unit); gl.uniform1f(L.uFlick, PP.flicker * k); gl.uniform1f(L.uSoft, PP.soft * k); gl.uniform1f(L.uGlowK, PP.glow); gl.uniform1f(L.uSpill, PP.spill); });
      gl.disableVertexAttribArray(PL); gl.enable(gl.DEPTH_TEST); gl.useProgram(prog);
    }

    return {
      gl,
      // "PS2 after dark": violet shadows, pink rim, purple fog (fogRange in camera metres).
      setLook(o) { Object.assign(look, o); applyLook(); },
      // 0 = neutral face, 1 = smile.
      setFace(k) { gl.useProgram(prog); k = Math.max(0, Math.min(1, k)); gl.uniform1f(u.face, k); gl.uniform1f(u.smileK, k); },
      // Eyes: gaze x (+ = toward his left), y (+ = down), each −1..1 of the eye's room; blink 0..1.
      // Mouth shapes (when Ali's are baked): shape a → b by k (indices into mouthShapes().shapes), on 0..1.
      setMouth(a = 0, b = a, k = 0, on = 1) { if (!MO) return; gl.useProgram(prog); gl.uniform3f(u.vis, a, b, Math.max(0, Math.min(1, k))); gl.uniform1f(u.visOn, Math.max(0, Math.min(1, on))); },
      mouthShapes() { return MO ? { shapes: MO.shapes, have: MO.have } : null; },
      setEyes(gx = 0, gy = 0, blink = 0) { gl.useProgram(prog); gl.uniform2f(u.gaze, Math.max(-1, Math.min(1, gx)), Math.max(-1, Math.min(1, gy))); gl.uniform1f(u.blink, Math.max(0, Math.min(1, blink))); },
      size(w, h, ch) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } if (ch > 0) cssH = ch; },
      // PS2 video out on/off and its settings ({ on, flicker, soft, thr, glow }). With it on, call present() after draw().
      setPost(o) { Object.assign(PP, o); if (PP.on && !pp) pp = buildPP(); },
      clear() {
        if (PP.on) { gl.bindFramebuffer(gl.FRAMEBUFFER, targets()[0].f); gl.useProgram(prog); }
        gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      },
      present,
      draw({ vp, model: M, bones, flash = 0 }) {
        gl.useProgram(prog);
        gl.uniformMatrix4fv(u.vp, false, vp);
        gl.uniformMatrix4fv(u.model, false, M);
        gl.uniformMatrix4fv(u.bones, false, bones);
        // How far the jaw hangs open (jaw vs head up-axes), for the mouth shadow.
        const h = 4 * 16 + 4, j = 17 * 16 + 4, dot = bones[h] * bones[j] + bones[h + 1] * bones[j + 1] + bones[h + 2] * bones[j + 2];
        const nh = Math.hypot(bones[h], bones[h + 1], bones[h + 2]) * Math.hypot(bones[j], bones[j + 1], bones[j + 2]) || 1;
        gl.uniform1f(u.mouth, Math.max(0, Math.min(1, (Math.acos(Math.max(-1, Math.min(1, dot / nh))) * 57.3 - 1.5) / 16)));
        gl.uniform3f(u.flash, flash, flash, flash * 0.9);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      },
    };
  }

  // Internal size for a canvas shown at cssW × cssH: the PS2's line count (at most 448 lines), or the
  // screen's own pixels when it has fewer. The browser upscales it smoothly.
  function ps2Size(cssW, cssH, maxLines = 448) {
    const dpr = window.devicePixelRatio || 1, h = Math.max(1, Math.round(Math.min(maxLines, cssH * dpr)));
    return [Math.max(1, Math.round(h * cssW / Math.max(1, cssH))), h];
  }

  window.PS2 = { m4, quat, project, createRenderer, ps2Size };
})();
