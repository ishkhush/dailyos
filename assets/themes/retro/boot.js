/* DailyOS · Retro theme loader. Loaded on every launch (small); does nothing until index.html's
   RetroHost calls DailyRetro.start() because the Retro theme is on.

   start({ mode }) adds the stage markup (the intro's canvases, dialogue box and HUD), loads Ali's
   character pack from this device, loads the runtime scripts in order, then transpiles ui.jsx with
   the page's own Babel and resolves with window.RetroUI. index.html renders RetroUI.App into #app
   through a portal, with a bridge to the app's real state (looks from Retro, data from the app).

   The pack (his character card, face sheet, mouth shapes, voice line and its mouth timing) is his
   own data and stays on this device: IndexedDB "dailyos-retro-ish". It is never synced, backed up,
   precached or deployed. Import it in Retro → Options → Ish. Without it, Retro runs with no character.
   A pack is one JSON file made on the Mac by mockups/retro/dev/ishpack.cjs (into art-source/retro/). */
(function () {
  'use strict';
  const BASE = './assets/themes/retro/';
  const RUNTIME = ['music.js', 'core.js', 'engine.js', 'ish.js', 'face.js', 'anim.js', 'clips.js', 'bottles.js', 'props.js', 'voice.js', 'intro.js'];
  const DB = 'dailyos-retro-ish', STORE = 'files', APP = 'dailyos-retro-ish', TEXT_KEY = 'dailyos-retro:voiceText';
  // The only paths a pack may carry, and what each one is.
  const KINDS = { 'assets/card.png': 'image', 'assets/card-face.png': 'image', 'local/mouths.png': 'image', 'assets/face/face.json': 'json', 'local/face-marks.json': 'json', 'local/mouths.json': 'json', 'local/voice.json': 'json', 'local/lips.json': 'json' };

  // ── the pack store (device only) ──
  function open() {
    return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'path' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function tx(mode, fn) {
    const db = await open();
    try {
      return await new Promise((res, rej) => { const t = db.transaction(STORE, mode), s = t.objectStore(STORE); const out = fn(s); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    } finally { db.close(); }
  }
  const allRecords = () => tx('readonly', s => s.getAll());

  async function loadPack() {
    const recs = await allRecords(); if (!recs.length) return null;
    const files = {}; let meta = null;
    for (const r of recs) {
      if (r.path === 'meta') meta = r.value;
      else if (r.kind === 'image' && r.blob) files[r.path] = URL.createObjectURL(r.blob);
      else if (r.kind === 'json') files[r.path] = r.value;
    }
    return files['assets/card.png'] ? { files, meta } : null;
  }
  async function packInfo() {
    try {
      const recs = await allRecords(), has = p => recs.some(r => r.path === p), meta = (recs.find(r => r.path === 'meta') || {}).value || {};
      return { imported: has('assets/card.png'), face: has('assets/card-face.png'), mouths: has('local/mouths.png'), voice: has('local/voice.json'), importedAt: meta.importedAt || 0 };
    } catch (e) { return { imported: false, error: true }; }
  }
  function dataUrlBlob(v) { // data:image/png;base64,… → Blob, without fetch (the page's CSP has no data: in connect-src)
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(v || ''); if (!m) return null;
    const bin = atob(m[2]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: m[1] });
  }
  // file: a File from <input type=file>. Replaces any pack already here. Throws a sentence for the person.
  async function importPack(file) {
    if (!file) throw new Error('No file chosen.');
    if (file.size > 40e6) throw new Error('That file is too big to be an Ish pack.');
    let o; try { o = JSON.parse(await file.text()); } catch (e) { throw new Error('That isn’t an Ish pack. Pick the ish-pack.json made on your Mac.'); }
    if (!o || o.app !== APP || !o.files || typeof o.files !== 'object') throw new Error('That isn’t an Ish pack. Pick the ish-pack.json made on your Mac.');
    const recs = [];
    for (const [path, v] of Object.entries(o.files)) {
      const kind = KINDS[path]; if (!kind) continue;
      if (kind === 'image') { const blob = dataUrlBlob(v); if (!blob) throw new Error('The pack’s picture ' + path + ' is damaged. Make the pack again.'); recs.push({ path, kind, blob }); }
      else if (v && typeof v === 'object') recs.push({ path, kind, value: v });
    }
    if (!recs.some(r => r.path === 'assets/card.png')) throw new Error('This pack has no character card. Make the pack again.');
    recs.push({ path: 'meta', kind: 'meta', value: { v: o.v || 1, importedAt: Date.now() } });
    await tx('readwrite', s => { s.clear(); recs.forEach(r => s.put(r)); });
    if (typeof o.text === 'string' && o.text.trim()) { try { localStorage.setItem(TEXT_KEY, o.text.trim().slice(0, 80)); } catch (e) { /* private mode */ } }
    return packInfo();
  }
  async function removePack() {
    await tx('readwrite', s => { s.clear(); });
    try { localStorage.removeItem(TEXT_KEY); } catch (e) { /* none */ }
  }

  // ── stage + scripts ──
  const MARKUP = `
<div id="stage" class="stage">
  <canvas id="bg" aria-hidden="true"></canvas>
  <main id="app" class="app off" inert></main>
  <div id="scrim" aria-hidden="true"></div>
  <canvas id="shd" aria-hidden="true"></canvas>
  <canvas id="chr" aria-hidden="true"></canvas>
  <canvas id="fx" aria-hidden="true"></canvas>
  <div id="bars" aria-hidden="true"><i></i><i></i></div>
  <div id="crt" aria-hidden="true"></div>
  <div id="flash" aria-hidden="true"></div>
</div>
<div id="dlg" class="dlg" role="status" aria-live="polite">
  <div class="dlg-box"><span class="dlg-name">ISH</span><div class="dlg-body" id="dlg-text"></div><span class="dlg-more" aria-hidden="true">▼</span></div>
</div>
<div id="hud" class="hud" role="dialog" aria-modal="true" aria-label="Retro intro">
  <header class="hud-top">
    <div class="hud-title slate">Character card<i>//</i>Model viewer</div>
    <div class="hud-meta slate">
      <div>Name: <em>Ish</em></div>
      <div>Model ID: <em>ISH-007</em><span class="sep">//</span>Polygons: <em id="poly">—</em><span class="wide"><span class="sep">//</span>128-bit realtime render</span></div>
    </div>
  </header>
  <div class="hud-load" id="load">Now loading…</div>
  <div class="hud-view" id="view-label" aria-live="polite">Front</div>
  <button class="hud-start" id="start" type="button"><span class="tri" aria-hidden="true">▶</span>Press start</button>
  <footer class="hud-bot slate">
    <ul class="stats" aria-label="Stats">
      <li>HP <span class="bar"><i style="--v:.9"></i></span><b>90</b></li>
      <li>ATK <span class="bar"><i style="--v:.86"></i></span><b>86</b></li>
      <li>DEF <span class="bar"><i style="--v:.72"></i></span><b>72</b></li>
      <li>SPD <span class="bar"><i style="--v:.95"></i></span><b>95</b></li>
      <li>Style <span class="bar"><i style="--v:.92"></i></span><b>92</b></li>
    </ul>
    <span class="hud-hint">Drag to rotate · tap to start</span>
  </footer>
</div>
<button class="snd slate" id="snd" type="button" aria-pressed="true">Sound on</button>
<button class="skip slate" id="skip" type="button" aria-label="Skip intro">Skip<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10h11V5l8 7-8 7v-5H3z"/></svg></button>
<div class="dbg" id="dbg" hidden></div>`;

  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.async = false; s.onload = res; s.onerror = () => rej(new Error('Couldn’t load ' + src.split('/').pop())); document.head.appendChild(s); });
  }
  function css() {
    if (document.getElementById('retro-css')) return Promise.resolve();
    return new Promise(res => { const l = document.createElement('link'); l.id = 'retro-css'; l.rel = 'stylesheet'; l.href = BASE + 'retro.css'; l.onload = l.onerror = res; document.head.appendChild(l); });
  }

  let started = null;
  function start(opts = {}) {
    if (started) return started;
    window.RetroBoot = { mode: opts.mode === 'intro' ? 'intro' : 'home', sound: opts.sound !== false }; // sound: the app's switch, before the intro can start
    window.RetroData = window.RetroData || {};
    started = (async () => {
      await css();
      if (!document.getElementById('retro-root')) { const d = document.createElement('div'); d.id = 'retro-root'; d.innerHTML = MARKUP; document.body.appendChild(d); }
      try { window.RetroPack = await loadPack(); } catch (e) { window.RetroPack = null; }
      for (const f of RUNTIME) await loadScript(BASE + f);
      const src = await fetch(BASE + 'ui.jsx').then(r => { if (!r.ok) throw new Error('Couldn’t load the Retro pages'); return r.text(); });
      const code = window.Babel.transform(src, { presets: ['react'], filename: 'retro-ui.jsx' }).code;
      // Its own scope: the app's script shares the page's global names (timeLabel, Icon, …).
      const el = document.createElement('script'); el.textContent = '(function(){\n' + code + '\n})();'; document.head.appendChild(el);
      if (!window.RetroUI) throw new Error('The Retro pages failed to start');
      return window.RetroUI;
    })();
    started.catch(() => { started = null; });
    return started;
  }

  window.DailyRetro = { start, importPack, removePack, packInfo };
})();
