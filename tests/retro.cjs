// Retro theme journey (headless Chrome, run by scripts/qa.cjs ui): its pages load on real app data,
// writes keep the app's stored shapes, days ahead can be picked, the app's own sheets open over it,
// the character pack stays on the device, and leaving Retro reloads into the chosen theme.
// No personal files: the pack used here is a generated 2×2 picture.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {installIsolation}=require('./support/isolation.cjs');
const debug=process.env.QA_DEBUG_URL||'http://127.0.0.1:9224';
const origin=process.env.QA_ORIGIN||'http://127.0.0.1:8765';
const cache=process.env.QA_CACHE||'/private/tmp';
const artifacts=process.env.QA_ARTIFACTS||'/private/tmp';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let cleanup=async()=>{};
(async()=>{
  const browser=await (await fetch(debug+'/json/version')).json();
  const browserWs=new WebSocket(browser.webSocketDebuggerUrl);await new Promise(r=>browserWs.addEventListener('open',r,{once:true}));
  let browserId=0;const browserPending=new Map();
  browserWs.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=browserPending.get(m.id);browserPending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}});
  const browserSend=(method,params={})=>new Promise((resolve,reject)=>{const id=++browserId;browserPending.set(id,{resolve,reject});browserWs.send(JSON.stringify({id,method,params}));});
  const {browserContextId}=await browserSend('Target.createBrowserContext');
  cleanup=async()=>{await browserSend('Target.disposeBrowserContext',{browserContextId});browserWs.close();};
  const {targetId}=await browserSend('Target.createTarget',{url:'about:blank',browserContextId});
  const target=(await (await fetch(debug+'/json/list')).json()).find(target=>target.id===targetId);
  const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));
  let id=0;const pending=new Map(),errors=[];
  const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}));});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push('console.error: '+m.params.args.map(a=>a.value||a.description||'').join(' ').slice(0,300));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value;};
  const until=async(expression,what,tries=60)=>{for(let i=0;i<tries;i++){if(await evaluate(expression))return;await wait(250);}assert.fail(what+' (timed out). Errors: '+errors.join('\n'));};
  const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(artifacts+'/retro-'+name+'.png',Buffer.from(r.data,'base64'));};
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('Network.setCacheDisabled',{cacheDisabled:true});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method!=='Fetch.requestPaused')return;const {requestId,request}=m.params;const host=new URL(request.url).hostname;if(/supabase|anthropic|api\.open-meteo/.test(host))return;if(/aladhan/.test(host)){send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'}],body:Buffer.from(JSON.stringify({data:{timings:{Fajr:'05:41',Sunrise:'06:52',Dhuhr:'12:38',Asr:'15:58',Maghrib:'18:22',Isha:'19:33'}}})).toString('base64')});return;}const file=request.url.includes('confetti.browser.min.js')?'dailyos-confetti.min.js':request.url.includes('react-dom.production')?'dailyos-react-dom.min.js':request.url.includes('react.production')?'dailyos-react.min.js':request.url.includes('babel.min.js')?'dailyos-babel-7.29.6.min.js':null;if(file)send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/javascript'},{name:'Access-Control-Allow-Origin',value:'*'}],body:fs.readFileSync(cache+'/'+file).toString('base64')});else send('Fetch.continueRequest',{requestId});});
  await installIsolation(send,ws);
  await send('Fetch.enable',{patterns:[{urlPattern:'*://*.supabase.co/*'},{urlPattern:'*://api.anthropic.com/*'},{urlPattern:'*://api.open-meteo.com/*'},{urlPattern:'*://api.aladhan.com/*'},{urlPattern:'*cdnjs.cloudflare.com*',requestStage:'Request'},{urlPattern:'*cdn.jsdelivr.net*',requestStage:'Request'}]});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  // Seed once (reloads keep the data): Retro on, a recurring and an ended habit, a legacy meal (no id)
  // and a scaled one, a gym check-in in the app's shape, an urgent with completedDates as an object.
  const day='2026-10-08';
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(!sessionStorage.getItem('retro-seeded')){sessionStorage.setItem('retro-seeded','1');localStorage.clear();
    const set=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
    set('dos_theme_v1','retro');set('dos_backup_meta_v1',{lastBackup:Date.now()});
    set('dos_habits_v1',[{id:'read',name:'Read',emoji:'📖',scope:'everyday',startDate:'2026-09-01',startTime:'09:00',endTime:'09:30'},{id:'old',name:'Old habit',emoji:'🧹',scope:'everyday',startDate:'2026-08-01',endDate:'2026-09-01'}]);
    set('dos_meals_v7',{'${day}':[{name:'Legacy oats',cal:300,carb:50,prot:10,fat:6},{id:'m2',name:'Rice ×2',cal:400,carb:88,prot:8,fat:2,fiber:2,_mult:2,_base:{id:'m2',name:'Rice',cal:200,carb:44,prot:4,fat:1,fiber:1}}]});
    set('dos_attend_v7',{'2026-10-06':{gym:true},'2026-10-04':{gym:false}});
    set('dos_urgent_v1',[{id:'u1',text:'Renew insurance',scope:'day',startDate:'${day}',endDate:'${day}',done:false}]);
  }
  window._cspEvents=[];document.addEventListener('securitypolicyviolation',e=>window._cspEvents.push(e.violatedDirective+':'+e.blockedURI));`});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{let sync;const listeners=new Set();let status={configured:true,connected:true,message:'Synced',pending:0,email:'test@example.test'};Object.defineProperty(window,'DailySync',{configurable:true,get:()=>sync,set:value=>{sync=value;sync.status=()=>({...status});sync.subscribe=fn=>{listeners.add(fn);fn({...status});return()=>listeners.delete(fn);};}});})();`});
  await send('Page.navigate',{url:origin+'/index.html'});
  const ld=k=>evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(k)}))`);
  const go=async route=>{await evaluate(`location.hash=${JSON.stringify(route)}`);await until(`!!document.querySelector('#app .page.p-${route}')`,'Retro '+route+' page renders');await wait(400);};

  // 1. A launch already in Retro opens straight on its pages (no intro), on the app's data.
  await until(`!!document.querySelector('#app .topbar')&&window.__retro&&window.__retro.state==='done'`,'Retro pages render on launch');
  assert.equal(await evaluate(`document.documentElement.dataset.identity`),'retro','Retro has its own identity (no rich/classic element rules)');
  assert(!await evaluate(`!!document.querySelector('.app-nav,.xp-panel')`),'The app shell is not drawn under Retro');
  assert.equal(await evaluate(`document.querySelector('#app .tb-lv b').textContent`),await evaluate(`String(DailyXP.progress(JSON.parse(localStorage.getItem('dos_xp_v1')||'{"total":0}').total).level)`),'Level comes from the app’s XP');
  assert.equal(await evaluate(`document.querySelector('#app .chip-sync span').textContent`),'Synced','Sync chip shows the app’s sync state');
  await until(`(window.RetroData.prayers||[]).length===5`,'Prayer times come from the app (Aladhan)');
  await shot('home-phone');

  // 2. Habits: today's board on real data (the ended habit is gone); ticking writes the app's shape.
  await go('habits');
  const names=await evaluate(`[...document.querySelectorAll('#app .qbt')].map(e=>e.dataset.id)`);
  assert(names.includes('read')&&!names.includes('old'),'Dated habits: active ones only ('+names+')');
  await evaluate(`document.querySelector('#app .qbt[data-id="read"] [role="checkbox"],#app .qbt[data-id="read"] button').click()`);await wait(500);
  assert.equal((await ld('dos_habit_checked_v1'))?.[day]?.read,true,'Ticking a quest writes dos_habit_checked_v1[day][id]');
  // Days ahead: never locked, any week ahead.
  assert.equal(await evaluate(`[...document.querySelectorAll('#app .qweek .cart')].filter(c=>c.disabled).length`),0,'No day ahead is locked');
  const r0=await evaluate(`document.querySelector('#app .qw-range').textContent`);
  for(let i=0;i<2;i++){await evaluate(`document.querySelector("#app .qw-step [aria-label='Next week']").click()`);await wait(350);}
  assert.notEqual(await evaluate(`document.querySelector('#app .qw-range').textContent`),r0,'Two weeks ahead');
  await evaluate(`document.querySelectorAll('#app .qweek .cart')[2].click()`);await wait(450);
  assert(await evaluate(`!!document.querySelector('#app .qweek .cart.on')`),'A day ahead opens its board');
  await shot('habits-ahead-phone');
  await evaluate(`document.querySelector('#app .qw-today').click()`);await wait(400);
  // Urgent: the app's completedDates object.
  await evaluate(`document.querySelector('#app .ug-tag').click()`);await wait(400);
  assert.deepEqual((await ld('dos_urgent_v1'))[0].completedDates,{[day]:true},'Urgent done is stored as completedDates {day:true}');

  // 3. Health: meals read in the app's shape (legacy without an id, scaled with _base).
  await go('health');
  const view=await evaluate(`RetroData.bridge.s.meals['${day}'].map(m=>[m.id,m.calories,m.servings])`);
  assert.deepEqual(view,[[`legacy-${day}-0`,300,1],['m2',200,2]],'Meals reach Retro as base macros + servings');
  await evaluate(`RetroData.bridge.meals.serving('${day}','m2',3)`);await wait(200);
  const m2=(await ld('dos_meals_v7'))[day][1];assert.equal(m2.cal,600);assert.equal(m2._mult,3);assert.equal(m2.name,'Rice ×3','Servings use the app’s mealAtMult');
  await evaluate(`RetroData.bridge.meals.remove('${day}','legacy-${day}-0')`);await wait(200);
  assert.deepEqual((await ld('dos_meals_v7'))[day].map(m=>m.id),['m2'],'A legacy meal deletes by its derived id');
  await evaluate(`RetroData.bridge.attend.toggle('${day}')`);await wait(200);
  assert.deepEqual((await ld('dos_attend_v7'))[day],{gym:true},'Gym check-in is stored as attend[day].gym');
  assert.throws?.call;assert.equal(await evaluate(`(()=>{try{RetroData.bridge.up('meals',x=>x);return 'wrote';}catch(e){return 'blocked';}})()`),'blocked','Meals cannot be written in Retro’s view shape');
  await shot('health-phone');

  // 4. Food AI opens the app's own chat over Retro (no key here: no request is made).
  await evaluate(`[...document.querySelectorAll('#app button')].find(b=>/Log food with AI/.test(b.textContent)).click()`);await wait(500);
  assert(await evaluate(`[...document.querySelectorAll('body *')].some(e=>/food/i.test(e.getAttribute&&e.getAttribute('aria-label')||'')||/What did you eat|food/i.test(e.placeholder||''))`),'The app’s food chat opens over Retro');
  await shot('food-chat-phone');
  await evaluate(`(document.querySelector('[aria-label="Close"],[aria-label="Close food chat"]')||[...document.querySelectorAll('button')].find(b=>/^(Close|Done|✕|×)$/.test(b.textContent.trim()))).click()`);await wait(300);

  // 4b. A relaunch runs the pages from this device's compiled copy (no Babel for ui.jsx). The caches
  // live in Retro's IndexedDB store, not in localStorage (whose ~5 MB the app's own data shares).
  await send('Page.reload');
  await until(`!!(window.RetroBoot&&RetroBoot.times&&RetroBoot.times.ready!=null)&&window.__retro&&__retro.state==='done'`,'Retro relaunches');
  assert.equal(await evaluate(`RetroBoot.times.uiCached`),true,'A relaunch uses the compiled pages');
  assert(await evaluate(`Object.keys(localStorage).every(k=>!/retro:ui|face-bake/.test(k))`),'Retro caches stay out of localStorage');

  // 5. Stack, Progress and Options render; the pack is device-only and round-trips.
  for(const r of ['stack','progress','settings']){await go(r);await shot(r+'-phone');}
  assert(await evaluate(`/Not on this device/.test(document.querySelector('#app .p-settings').textContent)`),'Options says the pack is not on this device');
  assert(await evaluate(`/No intro yet/.test(document.querySelector('#app .p-settings').textContent)`),'The Intro report waits for a first intro');
  const info=await evaluate(`(async()=>{const c=document.createElement('canvas');c.width=c.height=2;const b=await new Promise(r=>c.toBlob(r,'image/png'));const u=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b);});
    const file=new File([JSON.stringify({app:'dailyos-retro-ish',v:1,files:{'assets/card.png':u,'local/lips.json':{app:'retro-lips'},'evil/path.js':'x'}})],'ish-pack.json',{type:'application/json'});
    const i=await DailyRetro.importPack(file);let bad='';try{await DailyRetro.importPack(new File(['{"app":"nope"}'],'x.json'));}catch(e){bad=e.message;}
    const after=await DailyRetro.packInfo();await DailyRetro.removePack();return {i,after,bad,gone:(await DailyRetro.packInfo()).imported,keys:Object.keys(localStorage).filter(k=>/retro/i.test(k))};})()`);
  assert.equal(info.i.imported,true,'A pack imports');assert.match(info.bad,/isn’t an Ish pack/,'A wrong file is refused with a sentence');
  assert.equal(info.gone,false,'Remove clears it');assert(info.keys.every(k=>!k.startsWith('dos_')),'Retro keeps no dos_* keys (never synced or backed up)');

  // 6. Desktop layout.
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await wait(400);
  await go('home');await shot('home-desktop');await go('habits');await shot('habits-desktop');

  // 7. Leaving Retro: Options → Theme → OG reloads into OG; picking Retro again brings its pages back.
  await go('themes');
  await evaluate(`[...document.querySelectorAll('#app .th')].find(b=>b.textContent.trim()==='OG').click()`);await wait(200);
  await evaluate(`[...document.querySelectorAll('#app .th')].find(b=>b.textContent.trim()==='OG').click()`);
  await until(`document.documentElement.dataset.theme==='og'&&!!document.querySelector('.xp-panel')&&!document.getElementById('retro-root')`,'Leaving Retro reloads into OG');
  assert.equal(await ld('dos_theme_v1'),'og');
  assert.deepEqual(await evaluate(`window._cspEvents`),[],'No CSP violations');
  assert.deepEqual(errors.filter(e=>!/Failed to load resource|net::ERR|code generator has deoptimised/.test(e)),[],'No page errors');
  console.log('Passed: Retro loads on the app’s data (dated habits, XP, sync, prayers), writes keep the stored shapes (checks, urgent dates, meals + servings, check-ins), days ahead pick, the app’s food chat opens over it, the pack stays on the device, desktop renders, and leaving reloads into OG.');
})().catch(async e=>{console.error(e.stack||e.message||e);process.exitCode=1;}).finally(async()=>{await cleanup().catch(()=>{});});
