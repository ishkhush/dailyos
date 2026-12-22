(function() {
  const notes = {
    water: [[820,1560,0,.19,.035],[1160,680,.085,.20,.018]],
    complete: [[523.25,523.25,0,.18,.025],[783.99,783.99,.075,.24,.022]],
    save: [[440,660,0,.22,.023]], select: [[420,370,0,.095,.018]],
    xp: [[523.25,587.33,0,.22,.025],[659.25,783.99,.10,.28,.020]],
    level: [[523.25,523.25,0,.35,.025],[659.25,659.25,.09,.36,.020],[783.99,1046.5,.18,.45,.018]]
  };
  const urls = {};
  let context, last = 0, ready = false;
  const media = new Audio();
  media.preload = 'auto'; media.volume = .55;
  media.onended = () => { try { if(navigator.audioSession)navigator.audioSession.type='auto'; } catch {} };
  function wav(kind) {
    if (urls[kind]) return urls[kind];
    const tones = notes[kind] || notes.select, rate = 22050;
    const length = Math.ceil(Math.max(...tones.map(n => n[2]+n[3])) * rate), buffer = new ArrayBuffer(44 + length * 2), view = new DataView(buffer);
    const chars = (offset, str) => [...str].forEach((c,i) => view.setUint8(offset+i,c.charCodeAt(0)));
    chars(0,'RIFF'); view.setUint32(4,36+length*2,true); chars(8,'WAVE'); chars(12,'fmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true); view.setUint32(24,rate,true);
    view.setUint32(28,rate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true); chars(36,'data'); view.setUint32(40,length*2,true);
    const phases = tones.map(() => 0);
    for (let i=0;i<length;i++) {
      let sample = 0;
      tones.forEach(([from,to,delay,duration,volume],j) => {
        const t = i/rate-delay;
        if (t<0 || t>=duration) return;
        phases[j] += 2*Math.PI*from*Math.pow(to/from,t/duration)/rate;
        const envelope = Math.min(1,t/.012)*Math.exp(-7*t/duration)*Math.min(1,(duration-t)/.015);
        sample += Math.sin(phases[j])*volume*envelope;
      });
      view.setInt16(44+i*2,Math.max(-32767,Math.min(32767,Math.round(sample*32767))),true);
    }
    return urls[kind] = URL.createObjectURL(new Blob([buffer], {type:'audio/wav'}));
  }
  function unlock() {
    if (ready) return;
    try { if(JSON.parse(localStorage.getItem('dos_sound_v1')||'true')===false)return; } catch {}
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    const Ctx = window.AudioContext || window.webkitAudioContext;
    try { if (Ctx) { context ||= new Ctx(); context.resume().then(()=>context.suspend()).catch(()=>{}); } } catch {}
    ready = true;
  }
  document.addEventListener('pointerdown',unlock,{capture:true});
  document.addEventListener('keydown',unlock,{capture:true});

  // ── Fight-night effects (UFC theme). Original synthesized sounds: tones with
  // partials plus filtered noise, rendered once to WAV and played from a small
  // pool so a bell can ring over the crowd. Same sound toggle as play().
  const FX = {
    crowd:  {len:2.7, parts:[{n:1,at:0,dur:2.7,vol:.30,lp:[700,1500],hp:180,peak:.72,am:[6.5,.22]},{n:1,at:.1,dur:2.5,vol:.10,lp:[2600,3400],hp:900,peak:.8,am:[11,.35]}]},
    swell:  {len:1.5, parts:[{n:1,at:0,dur:1.5,vol:.42,lp:[500,3200],hp:160,peak:.78,am:[7,.18]}]},
    bell:   {len:1.9, parts:[{f:[1180,1180],at:0,dur:1.5,vol:.16,partials:[[1,1],[2.32,.5],[4.25,.24],[6.8,.1]],decay:4},{f:[1180,1180],at:.3,dur:1.55,vol:.16,partials:[[1,1],[2.32,.5],[4.25,.24],[6.8,.1]],decay:4}]},
    slam:   {len:.45, parts:[{f:[74,40],at:0,dur:.42,vol:.62,decay:7},{n:1,at:0,dur:.12,vol:.34,lp:[2400,900],hp:120}]},
    whoosh: {len:.42, parts:[{n:1,at:0,dur:.42,vol:.30,lp:[900,4200],hp:380,peak:.45}]},
    snap:   {len:.2,  parts:[{n:1,at:0,dur:.05,vol:.46,lp:[7000,5000],hp:900},{f:[190,95],at:0,dur:.14,vol:.22,decay:9}]},
    bloom:  {len:.9,  parts:[{f:[392,392],at:0,dur:.85,vol:.11,partials:[[1,1],[2,.42],[3,.18],[4,.08]],decay:5},{f:[587.33,587.33],at:.075,dur:.8,vol:.09,partials:[[1,1],[2,.4],[3,.15]],decay:5}]},
    unbloom:{len:.4,  parts:[{f:[587.33,392],at:0,dur:.38,vol:.07,partials:[[1,1],[2,.3]],decay:6}]},
    pour:   {len:.62, parts:[{n:1,at:0,dur:.6,vol:.12,lp:[900,1800],hp:300,peak:.4}].concat([0,1,2,3,4,5,6,7].map(i=>({f:[520+i*70,700+i*80],at:.03+i*.06,dur:.05,vol:.07,decay:6})))},
    drain:  {len:.55, parts:[{n:1,at:0,dur:.52,vol:.10,lp:[1600,600],hp:200,peak:.3}].concat([0,1,2,3,4,5].map(i=>({f:[980-i*90,760-i*90],at:.02+i*.075,dur:.05,vol:.06,decay:6})))},
    clink:  {len:.75, parts:[0,.11,.22].map(at=>({f:[2793,2793],at,dur:.45,vol:.07,partials:[[1,1],[1.58,.45],[2.22,.2]],decay:9})).concat([{n:1,at:.24,dur:.3,vol:.16,lp:[5200,2400],hp:1200,peak:.15}])},
    splash: {len:.32, parts:[{n:1,at:0,dur:.3,vol:.22,lp:[4200,1600],hp:700}]},
    paw:    {len:.36, parts:[{f:[62,38],at:0,dur:.18,vol:.34,decay:8},{n:1,at:.02,dur:.3,vol:.17,lp:[900,500],hp:90,am:[34,.6]}]},
    belt:   {len:.8,  parts:[{f:[96,52],at:0,dur:.4,vol:.55,decay:7},{f:[820,820],at:0,dur:.75,vol:.06,partials:[[1,1],[1.63,.6],[2.71,.3]],decay:5},{n:1,at:0,dur:.1,vol:.3,lp:[3000,1200],hp:200}]},
    flash:  {len:.3,  parts:[{n:1,at:0,dur:.06,vol:.3,lp:[8000,6000],hp:2500},{f:[2400,1800],at:.02,dur:.22,vol:.035,decay:6}]},
    tick:   {len:.12, parts:[{f:[1240,1240],at:0,dur:.1,vol:.08,partials:[[1,1],[2.7,.3]],decay:10}]},
    // Gadget sounds (one per object). Short, dry, no music.
    ding:   {len:1.6, parts:[{f:[1568,1568],at:0,dur:1.55,vol:.14,partials:[[1,1],[2.76,.42],[5.4,.18],[8.9,.06]],decay:3.2},{n:1,at:0,dur:.03,vol:.18,lp:[9000,6000],hp:2500}]},
    needle: {len:.09, parts:[{n:1,at:0,dur:.025,vol:.22,lp:[6000,4000],hp:1800},{f:[2100,1900],at:0,dur:.06,vol:.03,decay:12}]},
    clack:  {len:.26, parts:[{f:[210,150],at:0,dur:.16,vol:.36,partials:[[1,1],[2.4,.35],[3.9,.12]],decay:11},{n:1,at:0,dur:.05,vol:.32,lp:[3200,1400],hp:250}]},
    cinch:  {len:.42, parts:[{n:1,at:0,dur:.36,vol:.2,lp:[1400,3800],hp:500,peak:.7,am:[48,.5]},{f:[120,80],at:.34,dur:.07,vol:.22,decay:10}]},
    brush:  {len:.34, parts:[{n:1,at:0,dur:.32,vol:.12,lp:[2600,5200],hp:1400,peak:.35}]},
    poise:  {len:.5,  parts:[{n:1,at:0,dur:.38,vol:.06,lp:[5000,3000],hp:2400,peak:.5,am:[60,.4]},{f:[1860,1860],at:.4,dur:.09,vol:.05,partials:[[1,1],[2.6,.4]],decay:10}]},
    tear:   {len:.4,  parts:[{n:1,at:0,dur:.36,vol:.18,lp:[3600,6000],hp:900,peak:.25,am:[90,.85]}]},
    cape:   {len:.46, parts:[{n:1,at:0,dur:.44,vol:.2,lp:[520,1400],hp:110,peak:.4}]},
    stitch: {len:.1,  parts:[{f:[660,520],at:0,dur:.08,vol:.06,partials:[[1,1],[2,.3]],decay:12},{n:1,at:0,dur:.02,vol:.08,lp:[7000,5000],hp:3000}]},
    drop:   {len:.24, parts:[{f:[880,640],at:0,dur:.08,vol:.08,partials:[[1,1],[2.9,.3]],decay:12},{f:[700,560],at:.09,dur:.07,vol:.05,decay:14}]},
    cap:    {len:.2,  parts:[{n:1,at:0,dur:.03,vol:.3,lp:[9000,6000],hp:2600},{f:[3300,3300],at:0,dur:.16,vol:.05,partials:[[1,1],[1.5,.5],[2.3,.25]],decay:9}]},
    shutter:{len:.22, parts:[{n:1,at:0,dur:.025,vol:.32,lp:[7000,5000],hp:1500},{n:1,at:.09,dur:.03,vol:.26,lp:[6000,4000],hp:1200},{f:[150,90],at:0,dur:.08,vol:.12,decay:10}]},
    plate:  {len:.5,  parts:[{f:[140,90],at:0,dur:.28,vol:.36,decay:8},{f:[1260,1260],at:0,dur:.45,vol:.04,partials:[[1,1],[1.71,.5],[2.9,.2]],decay:6}]},
    toggle: {len:.12, parts:[{n:1,at:0,dur:.02,vol:.3,lp:[8000,5000],hp:2000},{f:[420,300],at:.005,dur:.06,vol:.1,decay:12}]},
    slosh:  {len:.5,  parts:[{n:1,at:0,dur:.48,vol:.09,lp:[500,900],hp:120,peak:.35,am:[7,.5]}]},
    seal:   {len:.3,  parts:[{f:[90,60],at:0,dur:.2,vol:.4,decay:9},{n:1,at:0,dur:.06,vol:.18,lp:[1800,900],hp:150}]}
  };
  const fxUrls = {}, pool = [0,1,2,3].map(()=>{const a=new Audio();a.preload='auto';return a;});
  let poolAt = 0;
  function render(kind) {
    if (fxUrls[kind]) return fxUrls[kind];
    const spec = FX[kind], rate = 22050, length = Math.ceil(spec.len*rate), out = new Float32Array(length);
    let seed = 7; const rnd = () => (seed = (seed*16807) % 2147483647) / 2147483647 * 2 - 1;
    for (const p of spec.parts) {
      const start = Math.floor(p.at*rate), n = Math.floor(p.dur*rate);
      let lpA = 0, lpB = 0, hpS = 0, phase = (p.partials||[[1,1]]).map(()=>0);
      for (let i=0;i<n && start+i<length;i++) {
        const t = i/rate, u = i/n;
        let env;
        if (p.peak) env = u<p.peak ? Math.pow(u/p.peak,1.6) : Math.pow(1-(u-p.peak)/(1-p.peak),1.3);
        else env = Math.min(1,t/.004)*Math.exp(-(p.decay||12)*u)*Math.min(1,(p.dur-t)/.012);
        if (p.am) env *= 1 - p.am[1]*(.5+.5*Math.sin(2*Math.PI*p.am[0]*t + 1.3*Math.sin(t*2.1)));
        let s = 0;
        if (p.n) {
          const cut = p.lp[0]*Math.pow(p.lp[1]/p.lp[0],u), a = 1-Math.exp(-2*Math.PI*cut/rate);
          lpA += a*(rnd()-lpA); lpB += a*(lpA-lpB);
          const h = 1-Math.exp(-2*Math.PI*(p.hp||20)/rate); hpS += h*(lpB-hpS);
          s = (lpB-hpS)*2.2;
        } else {
          const f = p.f[0]*Math.pow(p.f[1]/p.f[0],u);
          (p.partials||[[1,1]]).forEach(([r,amp],k)=>{phase[k]+=2*Math.PI*f*r/rate;s+=Math.sin(phase[k])*amp*Math.exp(-k*1.5*u);});
        }
        out[start+i] += s*p.vol*env;
      }
    }
    const buffer = new ArrayBuffer(44+length*2), view = new DataView(buffer);
    const chars = (offset,str) => [...str].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
    chars(0,'RIFF'); view.setUint32(4,36+length*2,true); chars(8,'WAVE'); chars(12,'fmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true); view.setUint32(24,rate,true);
    view.setUint32(28,rate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true); chars(36,'data'); view.setUint32(40,length*2,true);
    for (let i=0;i<length;i++) view.setInt16(44+i*2,Math.max(-32767,Math.min(32767,Math.round(Math.tanh(out[i]*1.2)*32767))),true);
    return fxUrls[kind] = URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
  }
  function soundOn() { try { return JSON.parse(localStorage.getItem('dos_sound_v1') || 'true') !== false; } catch { return true; } }

  window.DailyAudio = {
    // Fight-night effect. Returns the playing element (so a caller can stop a long
    // crowd bed), or null when sound is off, the page is hidden or audio is locked.
    fx(kind, volume = 1) {
      if (!FX[kind] || !soundOn() || document.hidden || !ready) return null;
      try { if(navigator.audioSession)navigator.audioSession.type='playback'; } catch {}
      const a = pool[poolAt++ % pool.length];
      try { a.pause(); a.src = render(kind); a.currentTime = 0; a.volume = Math.max(0,Math.min(1,volume)); a.play().catch(()=>{}); } catch { return null; }
      return a;
    },
    fxKinds: Object.keys(FX),
    play(kind) {
      let enabled = true; try { enabled = JSON.parse(localStorage.getItem('dos_sound_v1') || 'true'); } catch {}
      if (!enabled || document.hidden || Date.now()-last < 90 || !ready) return;
      last = Date.now();
      try { if(navigator.audioSession)navigator.audioSession.type='playback'; } catch {}
      // Short media playback bypasses iOS's silent switch without a looping unlock track.
      media.src = wav(kind); media.currentTime = 0;
      media.play().catch(()=>{});
    }, unlock
  };
})();
