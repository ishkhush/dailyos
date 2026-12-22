/* UFC theme runtime: window.UFC.
   Called explicitly from the React app (no DOM scanning). Every entry point is a
   no-op unless <html data-theme="ufc">. Owns: the "It's time" walkout intro,
   and the WebGL light shaders shared by Home and the intro (arena beams,
   prayer sky).
   The intro sound or clip and its setting live only on this device, in
   IndexedDB "dailyos-ufc-intro". They are never synced, backed up, precached
   or uploaded. */
(()=>{
 const root=document.documentElement;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const on=()=>root.dataset.theme==='ufc';
 const soundOn=()=>{try{return JSON.parse(localStorage.getItem('dos_sound_v1')||'true')!==false;}catch{return true;}};
 let voiceLive=false; // no other sounds while his voice plays
 const sound=(kind,vol)=>on()&&!voiceLive?(window.DailyAudio?.fx?.(kind,vol)||null):null;
 const buzz=ms=>{try{navigator.vibrate&&navigator.vibrate(ms);}catch{}};
 const dayKey=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
 const el=(tag,cls,html)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(html!=null)n.innerHTML=html;return n;};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

 /* ── WebGL: one full-screen triangle per canvas, 0.75x resolution ─────────
    gl(canvas, fragmentSource) → {draw(uniforms,t)} or null without WebGL.
    The caller decides when to draw (only visible, only when not hidden). */
 const NOISE='float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+7.;a*=.5;}return v;}';
 function gl(cv,fs){
  const g=cv&&cv.getContext('webgl',{antialias:false,alpha:false});if(!g)return null;
  const sh=(t,x)=>{const o=g.createShader(t);g.shaderSource(o,x);g.compileShader(o);return o;},p=g.createProgram();
  g.attachShader(p,sh(35633,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  g.attachShader(p,sh(35632,'precision highp float;uniform vec2 r;uniform float t;'+NOISE+fs));
  g.linkProgram(p);if(!g.getProgramParameter(p,35714))return null;g.useProgram(p);
  g.bindBuffer(34962,g.createBuffer());g.bufferData(34962,new Float32Array([-1,-1,3,-1,-1,3]),35044);
  const l=g.getAttribLocation(p,'a');g.enableVertexAttribArray(l);g.vertexAttribPointer(l,2,5126,false,0,0);
  const u={};
  return {draw(o,t){
   const w=Math.round(cv.clientWidth*.75),H=Math.round(cv.clientHeight*.75);if(!w||!H)return;
   if(cv.width!==w||cv.height!==H){cv.width=w;cv.height=H;}
   g.viewport(0,0,w,H);const L=k=>u[k]??=g.getUniformLocation(p,k);
   g.uniform2f(L('r'),w,H);g.uniform1f(L('t'),t);
   for(const k in o)o[k].length===3?g.uniform3fv(L(k),o[k]):g.uniform1f(L(k),o[k]);
   g.drawArrays(4,0,3);
  },lose(){g.getExtension('WEBGL_lose_context')?.loseContext();}};
 }
 const SHADERS={
  // Arena: four moving light beams through haze and a red floor glow; mx follows the pointer.
  // cl: cloud haze 0..1 softens and dims the beams; rn: rain or snow 0..1 falls inside the beams at speed sp.
  arena:'uniform float mx,cl,rn,sp;float rl(vec2 g){g.x+=g.y*.12*step(1.,sp);float cx=floor(g.x/3.),a=h(vec2(cx,3.1)),b=h(vec2(cx,8.7));float y=fract(g.y/r.y*2.2+t*sp*(.7+.6*a)+b);float L=mix(.08,.2,step(1.,sp));return step(.66,a)*smoothstep(0.,.02,y)*smoothstep(L,.02,y);}void main(){vec2 p=gl_FragCoord.xy/r;float A=r.x/r.y;vec3 c=vec3(.035,.03,.03);float bt=0.;for(int i=0;i<4;i++){float f=float(i);vec2 o=vec2(.42+f*.17+(mx-.5)*.05*f,1.25);vec2 d=normalize(vec2((p.x-o.x)*A,p.y-o.y));float an=atan(d.x,-d.y)+sin(t*.22+f*1.9)*.3;float b=smoothstep(.17+cl*.12,0.,abs(an))*(1.-cl*.35);float sm=.55+.75*fb(vec2(p.x*3.*A-t*.07,p.y*3.+f*3.));c+=vec3(.62,.6,.64)*b*sm*(.1+.5*p.y);bt+=b;}c+=vec3(.5,.5,.54)*cl*.045*(.3+.7*p.y);c+=vec3(.75,.78,.86)*rn*rl(gl_FragCoord.xy)*min(1.,bt*2.2)*(.35+.5*p.y);c*=mix(1.,.45,smoothstep(.55,.72,p.x));c+=vec3(.55,0.,.02)*exp(-length(vec2((p.x-.76)*A*.6,p.y-.02))*2.2)*.55;gl_FragColor=vec4(c+(h(gl_FragCoord.xy+t)-.5)*.035,1.);}',
  // Intro: the same beams, centred, with a brightness uniform lt.
  walk:'uniform float lt;void main(){vec2 p=gl_FragCoord.xy/r;float A=r.x/r.y;vec3 c=vec3(.02,.018,.018);for(int i=0;i<4;i++){float f=float(i);vec2 o=vec2(.2+f*.2,1.25);vec2 d=normalize(vec2((p.x-o.x)*A,p.y-o.y));float an=atan(d.x,-d.y)+sin(t*.5+f*1.9)*.35;float b=smoothstep(.16,0.,abs(an));float sm=.55+.75*fb(vec2(p.x*3.*A-t*.1,p.y*3.+f*3.));c+=vec3(.62,.6,.64)*b*sm*(.1+.5*p.y)*lt;}c+=vec3(.6,0.,.03)*exp(-length(vec2((p.x-.5)*A*.6,p.y+.05))*2.)*.7*lt;gl_FragColor=vec4(c+(h(gl_FragCoord.xy+t)-.5)*.03,1.);}',
  // Prayer sky: zenith z, middle m, horizon o, sun s; sun at x,y; st = stars and moon; cl = clouds;
  // ph = tonight's moon phase (0 new, .5 full), lit from the right while waxing.
  sky:'uniform vec3 z,m,o,s;uniform float x,y,st,cl,ph;void main(){vec2 p=gl_FragCoord.xy/r;float A=r.x/r.y;vec3 c=mix(o,m,smoothstep(0.,.42,p.y));c=mix(c,z,smoothstep(.35,1.,p.y));vec2 q=vec2((p.x-x)*A,p.y-y);float D=length(q);c+=s*exp(-D*3.2)*.75*(1.-st);c+=s*exp(-D*9.)*.6*(1.-st);vec2 cp=vec2(p.x*A*1.3+t*.012,p.y*4.2);float f=fb(cp+fb(cp*1.7)*.6);float C=smoothstep(.5,.82,f)*cl*smoothstep(0.,.25,p.y);vec3 lit=mix(m*.75,s*1.05+.1,clamp(exp(-D*1.7)*1.5,0.,1.));c=mix(c,lit,C*.8);float disc=smoothstep(.078,.07,D);c=mix(c,max(c,mix(s+.5,vec3(1.,.97,.86),.55)),disc*(1.-st));vec2 g=floor(gl_FragCoord.xy/9.),gf=fract(gl_FragCoord.xy/9.)-.5;float hs=h(g);vec2 so=vec2(h(g+1.3),h(g+5.1))-.5;float k=step(.93,hs)*smoothstep(.13+.1*h(g+9.),.0,length(gf-so*.7))*1.6*st*smoothstep(.12,.5,p.y);c+=k*(.5+.5*sin(t*2.+h(g+3.)*40.));vec2 mq=vec2((p.x-.88)*A,p.y-.68);vec2 mu=mq/.11;float dk=1.-smoothstep(.92,1.,length(mu));float mw=sqrt(max(0.,1.-mu.y*mu.y));float kk=cos(6.2832*ph);float ml=ph<.5?smoothstep(kk*mw-.07,kk*mw+.07,mu.x):1.-smoothstep(-kk*mw-.07,-kk*mw+.07,mu.x);float mo=dk*max(ml,.06);c+=mo*st*vec3(.95,.96,1.);c+=exp(-length(mq)*6.)*.16*st*(.3+.7*(.5-.5*kk));float ri=.055+.05*fb(vec2(p.x*7.,2.))+.02*n(vec2(p.x*42.,1.));c=mix(c,z*.12+o*.05,smoothstep(ri+.006,ri-.006,p.y));c*=mix(.72,1.,smoothstep(0.,.5,p.y));gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)*.02,1.);}'
 };

 /* ── Intro storage (device only) ──────────────────────────────────────── */
 const DB='dailyos-ufc-intro';
 function idb(){return new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
 async function kv(mode,key,value){
  const db=await idb();
  try{return await new Promise((res,rej)=>{const tx=db.transaction('kv',mode==='get'?'readonly':'readwrite'),s=tx.objectStore('kv');const q=mode==='get'?s.get(key):mode==='del'?s.delete(key):s.put(value,key);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});}
  finally{db.close();}
 }
 const withTimeout=(p,ms,fallback)=>Promise.race([p,new Promise(r=>setTimeout(()=>r(fallback),ms))]).catch(()=>fallback);

 /* Timings of the owner's "It's time" recording, measured from the waveform
    (pitch track, hiss band, silence gap) and checked against his notes; all
    within 40 ms of them. Stored with the clip so the picture follows it. */
 const OWNER_MARKS={its:.06,jump:4.05,ts:4.30,cut:4.60,time:5.20,full:5.34,rakeEnd:6.90,end:7.05,tail:7.41,short:3.60};
 // Marks for any other clip, derived from its own loudness envelope.
 function marksFrom(env,step,duration){
  const max=Math.max(...env)||1,hi=.12*max,sil=.035*max,n=env.length;
  let a=env.findIndex(v=>v>hi);if(a<0)a=0;
  let lastV=n-1;while(lastV>a&&env[lastV]<.06*max)lastV--;
  let best=[0,0],run=-1;
  for(let i=a+Math.round(.3/step);i<=lastV;i++){
   if(env[i]<sil){if(run<0)run=i;}else if(run>=0){if(i-run>best[1]-best[0])best=[run,i];run=-1;}
  }
  const its=a*step,end=lastV*step;
  let cut,time;
  if((best[1]-best[0])*step>=.25){cut=best[0]*step;time=best[1]*step;}
  else{time=Math.min(Math.max(its+.4,end-.3),its+1.2);cut=time-.25;}
  return {its,jump:Math.max(its+.2,cut-.55),ts:Math.max(its+.3,cut-.3),cut,time,full:time+.14,rakeEnd:Math.max(time+.3,end-.15),end:Math.max(end,time+.4),tail:Math.max(duration||0,end+.35),short:Math.max(0,cut-1)};
 }
 async function analyse(buf,duration){
  try{
   const Ctx=window.AudioContext||window.webkitAudioContext;const ctx=new Ctx();
   const audio=await new Promise((res,rej)=>{const p=ctx.decodeAudioData(buf.slice(0),res,rej);if(p&&p.then)p.then(res,rej);});
   ctx.close?.();
   const data=audio.getChannelData(0),rate=audio.sampleRate,step=.01,hop=Math.round(rate*step),count=Math.min(Math.floor(data.length/hop),3000);
   const env=[];for(let f=0;f<count;f++){let s=0;for(let i=f*hop;i<(f+1)*hop;i++)s+=data[i]*data[i];env.push(Math.sqrt(s/hop));}
   const m=marksFrom(env,step,audio.duration||duration);
   // The owner's recording: same length and the same "TIME!" hit → keep his measured marks.
   if(Math.abs((audio.duration||duration)-7.42)<.2&&Math.abs(m.time-OWNER_MARKS.time)<.15)return {...OWNER_MARKS};
   return m;
  }catch{return null;}
 }

 let clip=null,prefetching=null; // {url,kind,name,duration,marks,size,dev}
 const pub=()=>clip&&{name:clip.name,duration:clip.duration,size:clip.size,kind:clip.kind,dev:!!clip.dev,marks:clip.marks};
 function prefetch(){
  if(prefetching)return prefetching;
  getMode();
  prefetching=withTimeout(kv('get','clip'),1500,null).then(async rec=>{
   if(clip?.url)URL.revokeObjectURL(clip.url);clip=null;
   if(rec?.blob){
    const kind=rec.kind||(/^audio\//.test(rec.blob.type)?'audio':'video');
    // Older records (video only) kept just two onsets.
    const marks=rec.marks||(rec.time!=null?{its:rec.its,jump:rec.time-.9,ts:rec.time-.7,cut:rec.time-.5,time:rec.time,full:rec.time+.14,rakeEnd:rec.time+1.3,end:rec.time+1.5,tail:Math.max(rec.duration||0,rec.time+1.9),short:Math.max(0,rec.its-.2)}:{...OWNER_MARKS});
    clip={url:URL.createObjectURL(rec.blob),kind,name:rec.name,duration:rec.duration,marks,size:rec.blob.size};
   }else if(/^(localhost|127\.0\.0\.1)$/.test(location.hostname)){
    // Local preview only: the owner's private file next to the repo (git-ignored,
    // never deployed or precached). On the live site this is never requested.
    const r=await fetch('./art-source/ufc/its-time.mp3',{cache:'no-store'}).catch(()=>null);
    if(r&&r.ok){const b=await r.blob();clip={url:URL.createObjectURL(b),kind:'audio',name:'its-time.mp3 (local preview)',duration:7.44,marks:{...OWNER_MARKS},size:b.size,dev:true};}
   }
   return pub();
  });
  return prefetching;
 }
 // Modes: every = full every time · daily = full once a day, short after · short · off
 let modeCache='daily';
 async function getMode(){const m=await withTimeout(kv('get','mode'),1500,null);return modeCache=['every','daily','short','off'].includes(m)?m:'daily';}
 async function setMode(m){modeCache=m;await kv('put','mode',m);}
 async function setClip(file){
  if(!file||!/^(audio|video)\//.test(file.type))throw Error('Choose a sound or video file.');
  if(file.size>80*1024*1024)throw Error('That file is over 80 MB. Trim it and try again.');
  const kind=/^audio\//.test(file.type)?'audio':'video';
  const duration=await new Promise(res=>{const v=el(kind);v.preload='metadata';v.onloadedmetadata=()=>{res(v.duration||0);URL.revokeObjectURL(v.src);};v.onerror=()=>res(0);v.src=URL.createObjectURL(file);});
  const buf=await file.arrayBuffer();const marks=(await analyse(buf,duration))||{...OWNER_MARKS};
  await kv('put','clip',{blob:new Blob([buf],{type:file.type}),name:file.name,kind,duration,marks});
  prefetching=null;return prefetch();
 }
 async function removeClip(){await kv('del','clip');if(clip?.url)URL.revokeObjectURL(clip.url);clip=null;prefetching=null;}

 /* ── The walkout ──────────────────────────────────────────────────────────
    One rAF loop reads the clip's currentTime and sets the whole picture from
    it, so the words land on the voice. No timers drive the picture. */
 let introActive=false;
 const dateLine=()=>new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase();
 function stage(){
  let s=document.getElementById('ufc-intro');
  if(!s){
   s=el('div','ufc-intro',`<canvas class="i-lights"></canvas><div class="i-arena"></div><div class="i-edge"></div><div class="i-clipbox"></div>
    <p class="i-words" aria-hidden="true"><span class="i-its">It’s</span><span class="i-time">Time!</span></p>
    <div class="i-burst"></div>
    <div class="i-gate"><span class="i-k">${dateLine()}</span><button type="button" class="i-walk"><span>Tap to</span><span>walk out</span></button><button type="button" class="i-skip">Skip intro</button></div>
    <div class="i-door" aria-hidden="true"><i></i><i></i></div>`);
   s.id='ufc-intro';s.setAttribute('role','dialog');s.setAttribute('aria-modal','true');s.setAttribute('aria-label','Walkout intro');
   document.body.appendChild(s);
  }
  return s;
 }
 let raf=0,media=null,actx=null,cleanup=null,endTimer=0;
 function end(fast){
  cancelAnimationFrame(raf);raf=0;clearTimeout(endTimer);voiceLive=false;
  const m=media;media=null;
  // Let the crowd tail finish under the app unless the user skipped.
  if(m){if(fast){try{m.pause();}catch{}}else setTimeout(()=>{try{m.pause();}catch{}},900);}
  if(actx){const c=actx;actx=null;setTimeout(()=>{try{c.close();}catch{}},fast?0:1000);}
  const s=document.getElementById('ufc-intro');
  if(cleanup){cleanup();cleanup=null;}
  if(s){s.dataset.stage='out';setTimeout(()=>{s.querySelector('.i-lights')?.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();s.remove();},fast||reduce.matches?80:560);}
  introActive=false;
 }
 // Sets the picture for time t (seconds on the clip's own clock).
 function paint(s,t,M,state){
  const its=s.querySelector('.i-its');
  let ph='dark';
  if(t>=M.end)ph='open';else if(t>=M.time)ph='time';else if(t>=M.cut)ph='cut';else if(t>=M.jump)ph='jump';else if(t>=M.its)ph='its';
  if(ph!==state.ph){
   s.dataset.ph=ph;
   if(ph==='time'&&!state.hit){state.hit=1;buzz([22,30,40]);}
   if(ph==='open')state.openAt=performance.now();
   state.ph=ph;
  }
  if(ph==='its'){
   const p=clamp((t-M.its)/(M.jump-M.its),0,1),e=Math.pow(p,1.15);
   s.style.setProperty('--sc',(.34+.5*e).toFixed(3));s.style.setProperty('--light',(.06+.6*e).toFixed(3));
  }else if(ph==='jump'){s.style.setProperty('--sc','1');s.style.setProperty('--light','.78');}
  if(ph==='time'||ph==='open')s.style.setProperty('--rake',clamp((t-M.full)/(M.rakeEnd-M.full),0,1).toFixed(3));
  if(!state.gl&&state.gl!==null){state.gl=gl(s.querySelector('.i-lights'),SHADERS.walk);}
  const lt=ph==='dark'?.06:ph==='its'?parseFloat(s.style.getPropertyValue('--light'))||.06:ph==='cut'?.12:1;
  state.gl?.draw({lt},t);
 }
 // version: 'full' | 'short'. gesture: inside a real tap (sound may start).
 function play({gesture=false,force=false,version='full'}={}){
  if(!on()&&!force)return;
  if(introActive&&document.getElementById('ufc-intro')?.dataset.stage==='play')return;
  const s=stage();introActive=true;
  const M=clip?.marks||OWNER_MARKS;
  const withSound=!!clip&&soundOn()&&gesture;
  if(!withSound)version='short'; // no voice to follow → the short picture on its own clock
  const start=version==='short'?M.short:0;
  s.dataset.stage='play';s.dataset.ph='dark';s.dataset.version=version;s.classList.toggle('has-video',withSound&&clip.kind==='video');
  s.style.setProperty('--sc','.34');s.style.setProperty('--light','.06');s.style.setProperty('--rake','0');
  const skip=e=>{if(e.type==='keydown'&&!['Escape','Enter',' '].includes(e.key))return;e.preventDefault?.();end(true);};
  setTimeout(()=>{s.addEventListener('pointerdown',skip);document.addEventListener('keydown',skip,true);},150);
  cleanup=()=>{s.removeEventListener('pointerdown',skip);document.removeEventListener('keydown',skip,true);};
  if(reduce.matches){ // End state only: the word, then into the app.
   s.dataset.ph='time';s.style.setProperty('--rake','1');endTimer=setTimeout(()=>end(false),900);return;
  }
  const state={ph:'',hit:0,openAt:0,gl:undefined};
  let clock;
  if(withSound){
   media=el(clip.kind);media.playsInline=true;media.setAttribute('playsinline','');media.preload='auto';media.src=clip.url;
   if(clip.kind==='video')s.querySelector('.i-clipbox').replaceChildren(media);
   try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
   // Short version: 60 ms fade-in through a gain node (iOS ignores element volume).
   try{
    const Ctx=window.AudioContext||window.webkitAudioContext;actx=new Ctx();
    const g=actx.createGain();actx.createMediaElementSource(media).connect(g).connect(actx.destination);
    const now=actx.currentTime;g.gain.setValueAtTime(start>0?0:1,now);if(start>0)g.gain.linearRampToValueAtTime(1,now+.06);
    actx.resume?.();
   }catch{actx=null;}
   try{media.currentTime=start;}catch{}
   voiceLive=true;
   const p=media.play();if(p&&p.catch)p.catch(()=>end(true));
   const t0=performance.now();let lastT=-1,lastMove=t0;
   // The picture waits while the sound waits; after 2 s of no progress, open the app.
   clock=()=>{if(!media)return null;const t=media.currentTime,now=performance.now();if(t!==lastT){lastT=t;lastMove=now;}else if(now-lastMove>2000)return null;return Math.max(t,start);};
  }else{
   const t0=performance.now();clock=()=>start+(performance.now()-t0)/1000;
   let slammed=false;const c0=clock;clock=()=>{const t=c0();if(!slammed&&t>=M.time){slammed=true;sound('slam',.9);}return t;};
  }
  const loop=()=>{
   const t=clock();
   if(t==null){end(true);return;}
   paint(s,t,M,state);
   if(state.openAt&&performance.now()-state.openAt>420){end(false);return;}
   if(t>=M.tail+.2||media?.ended){end(false);return;}
   raf=requestAnimationFrame(loop);
  };
  raf=requestAnimationFrame(loop);
 }
 function gate(version){
  const s=stage();introActive=true;s.dataset.stage='gate';
  const walk=s.querySelector('.i-walk'),skipBtn=s.querySelector('.i-skip');
  walk.focus({preventScroll:true});
  const go=e=>{e.preventDefault();e.stopPropagation();s.removeEventListener('click',go);markPlayed(version);play({gesture:true,version});};
  skipBtn.addEventListener('click',e=>{e.stopPropagation();s.removeEventListener('click',go);markPlayed(version);end(true);},{once:true});
  s.addEventListener('click',go);
 }
 const markPlayed=version=>{if(version==='full')kv('put','last',dayKey()).catch(()=>{});};
 // Cold open: cover synchronously so the app never flashes, then decide.
 async function boot(){
  if(!on())return;
  const s=stage();s.dataset.stage='cover';introActive=true;
  setTimeout(()=>{if(document.getElementById('ufc-intro')?.dataset.stage==='cover')end(true);},2500);
  try{
   const [mode,last]=await Promise.all([getMode(),withTimeout(kv('get','last'),1500,null)]);
   if(mode==='off'){end(true);return;}
   const version=mode==='every'||(mode==='daily'&&last!==dayKey())?'full':'short';
   const c=await withTimeout(prefetch(),1500,null);
   // A sound needs a real tap on a cold open (iPhone): show the walkout gate.
   if(c&&soundOn())gate(version);else{markPlayed(version);play({gesture:false,version});}
  }catch{end(true);}
 }
 // Picking the theme is a real tap: the full walkout plays inside it.
 function pick(){if(modeCache==='off')return;markPlayed('full');play({gesture:true,force:true,version:'full'});}
 function preview(version='full'){play({gesture:true,force:true,version});}

 window.UFC={
  on,sound,buzz,gl,SHADERS,
  intro:{boot,pick,preview,prefetch,getMode,setMode,setClip,removeClip,clip:pub,active:()=>introActive,MARKS:OWNER_MARKS}
 };
 if(on())boot();
})();
