/* Retro theme: shared plumbing for the intro, the live card and the React pages.
   - prefs: music and SFX volume, vibration (localStorage "dailyos-retro:prefs", device-only:
     sync and backup only take dos_* keys). Sound follows the app's dos_sound_v1 (boot.js).
   - file(path) / json(path): Ali's character pack (his card, face sheet, mouths, voice), imported
     on the device into IndexedDB "dailyos-retro-ish" (boot.js). Never fetched from the site.
   - one AudioContext for everything, created on the first tap (iOS needs a gesture).
   - sfx(kind): the menu sound kit from music.js; buzz(): haptics where the device has them.
   - a tiny event bus: emit('quest') → the card fist-pumps, emit('level') → it celebrates. */
(function () {
  'use strict';
  const KEY = 'dailyos-retro:prefs';
  const DEF = { sound: true, music: 0.8, sfx: 0.7, vibration: true };
  let prefs = { ...DEF };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
  if (window.RetroBoot && typeof window.RetroBoot.sound === 'boolean') prefs.sound = window.RetroBoot.sound; // the app's Sound (dos_sound_v1) wins

  const subs = {};
  let ac = null, kit = null;
  const R = {
    prefs: () => ({ ...prefs }),
    setPref(k, v) {
      prefs[k] = v; try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* private mode */ }
      if (k === 'sfx' && kit) kit.setVolume(v);
      R.emit('prefs', prefs);
    },
    // The shared AudioContext. Pass create=true only from inside a tap/click.
    audio(create = false) {
      if (!ac && window.__retroAC) { ac = window.__retroAC; window.__retroAC = null; } // unlocked by the theme tap (index.html)
      if (!ac && create) { try { const A = window.AudioContext || window.webkitAudioContext; ac = new A({ latencyHint: 'interactive' }); } catch (e) { ac = null; } }
      if (ac && ac.state === 'suspended') ac.resume();
      return ac;
    },
    sfx(kind, arg, delay) {
      if (!prefs.sound) return;
      const a = R.audio(true); if (!a) return;
      if (!kit) { kit = window.RetroMusic.ui(a); kit.setVolume(prefs.sfx); }
      kit.play(kind, arg, delay);
    },
    buzz(p = 12) { if (!prefs.vibration) return; try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* none */ } },
    on(n, f) { (subs[n] || (subs[n] = new Set())).add(f); return () => subs[n].delete(f); },
    emit(n, d) { (subs[n] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } }); },
    // The imported pack: { files: { path: blob URL | parsed JSON } } (boot.js). null = not imported.
    file: path => { const f = window.RetroPack && window.RetroPack.files[path]; return typeof f === 'string' ? f : null; },
    json: path => { const f = window.RetroPack && window.RetroPack.files[path]; return f && typeof f === 'object' ? f : null; },
    card: null,   // the live player card (anim.js mountCard), registered by the Home page
    intro: null,  // { replay() } registered by intro.js
    reduced: () => new URLSearchParams(location.search).has('rm') || matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
  window.Retro = R;
})();
