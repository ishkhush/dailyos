/* Retro mockup: every page of the app in the Retro world. React 18 + in-browser Babel, the same
   stack the app uses, so integration is a port: each page takes state shaped like the app's
   dos_* keys (data.js) and an `act` object of updaters.
   Mockup only: nothing here calls AI, the network or the app's storage. The food coach replies
   with a canned estimate; photos are placeholders or a picture you pick (kept in memory only). */
const { useState, useEffect, useRef, useMemo, useLayoutEffect } = React;
// DailyOS · Retro theme pages. Loaded by boot.js and rendered by index.html's RetroHost with a bridge
// to the app's real state (D.bridge): looks from Retro, data and features from the app. D (window.RetroData)
// is refilled on every app render with today, the app's helpers (dated habits, urgent dates, gym days,
// XP levels) and live weather / prayer times.
const D = window.RetroData, RT = window.Retro, BR = () => D.bridge;
const sfx = (k, a, d) => RT.sfx(k, a, d), buzz = p => RT.buzz(p);
const lvOf = xp => D.xpOf(xp).level; // the app's levels (dailyos-xp.js)
const ROUTES = { home: ['Player card', 'Home'], health: ['Training', 'Health'], habits: ['Quests', 'Habits'], stack: ['Inventory', 'Stack'], progress: ['Gallery', 'Progress'], settings: ['Options', 'Settings'], themes: ['Theme', 'Select'] };
const NAV = [['home', 'Home'], ['health', 'Health'], ['habits', 'Habits'], ['stack', 'Stack'], ['progress', 'Progress']];
const routeOf = () => { const h = location.hash.slice(1); return ROUTES[h] ? h : 'home'; };
const dateOf = k => new Date(k + 'T12:00:00');
const fmtDay = (k, o = { weekday: 'short', day: 'numeric', month: 'short' }) => dateOf(k).toLocaleDateString('en-GB', o);
const to12 = hm => { const [h, m] = hm.split(':').map(Number); return `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const uid = p => p + Math.random().toString(36).slice(2, 8);
const clamp01 = x => Math.max(0, Math.min(1, x));
const addDays = (k, n) => { const d = dateOf(k); d.setDate(d.getDate() + n); return D.dk(d); };
const mondayOf = k => { const d = dateOf(k), wd = (d.getDay() + 6) % 7; return addDays(k, -wd); };
const habitsForDay = (s, k) => D.habitsForDay(k); // the app's dated habits (dayOnly = this day's own quest)
// Quest times, as the app (index.html timeLabel / timeMinutes / validTimeRange / habitSlot): a base
// time on the quest, which one day can override in planner[day].habitTimes[id].
const timeMinutes = t => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null;
const timeLabel = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
const validTimeRange = (a, b) => !a || !b || timeMinutes(b) > timeMinutes(a);
const slotOf = (s, h, k) => D.slotOf(h, k);
// "7:00–7:30 AM" when both share AM/PM, else "9:30 PM–12:00 AM"; "From 11:00 PM"; "Until 9:00 AM".
const rangeLabel = ({ start: a, end: b }) => { if (a && b) { const x = timeLabel(a), y = timeLabel(b); return x.slice(-2) === y.slice(-2) ? `${x.slice(0, -3)}–${y}` : `${x}–${y}`; } return a ? `From ${timeLabel(a)}` : b ? `Until ${timeLabel(b)}` : ''; };
const rangeSpoken = ({ start: a, end: b }) => a && b ? `${timeLabel(a)} to ${timeLabel(b)}` : a ? `from ${timeLabel(a)}` : b ? `until ${timeLabel(b)}` : 'any time';
// Streak as of a day (that day may still be open: it doesn't break the run until it's over).
function streakAt(id, checked, from) { let n = 0; for (let i = 0; i <= 365; i++) { const k = addDays(from, -i); if (checked[k] && checked[k][id]) n++; else if (i > 0) break; } return n; }
const streakOf = (id, checked) => streakAt(id, checked, D.today);
function bestStreak(id, checked) { let best = 0, run = 0, prev = ''; Object.keys(checked).sort().forEach(k => { if (!(checked[k] || {})[id]) return; run = prev && addDays(prev, 1) === k ? run + 1 : 1; prev = k; best = Math.max(best, run); }); return best; }
function dayInfo(s, k) { return D.dayInfoOf(k); } // the app's schedule + day overrides (effDayInfo)
const mealMacro = (m, k) => (m[k] || 0) * (m.servings || 1);
// Targets follow the day type (gym or rest), as the app's TARGETS do.
const targetsFor = (s, k) => s.targets[dayInfo(s, k).type] || s.targets.gym;
const dayTot = (s, k, f) => Math.round(sum(s.meals[k] || [], m => mealMacro(m, f)));
const urgentOn = (u, k) => D.urgentOn(u, k); // the app's reminder dates (day, week, range, every day)
const urgentDone = (u, k) => D.urgentDone(u, k);
const reducedNow = () => RT.reduced();

// ── icons (inline SVG, 24 grid, square caps: pixel-ish) ──
const ICONS = {
  home: <path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" />,
  health: <path d="M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8" />,
  habits: <path d="M4 4h16v16H4zM8 12l3 3 5-6" />,
  stack: <path d="M9 3h6v4l3 4v10H6V11l3-4zM6 14h12" />,
  progress: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
  plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="3.2" />,
  left: <path d="M15 5l-7 7 7 7" />, right: <path d="M9 5l7 7-7 7" />,
  drop: <path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="M5 12l5 5 9-10" />,
  mic: <><rect x="9" y="3" width="6" height="11" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  play: <path d="M7 4v16l13-8z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none" />,
  stop: <rect x="6" y="6" width="12" height="12" fill="currentColor" stroke="none" />,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  camera: <><path d="M3 7h4l2-3h6l2 3h4v13H3z" /><circle cx="12" cy="13" r="4" /></>,
  image: <><rect x="3" y="4" width="18" height="16" /><path d="M3 16l5-5 4 4 3-3 6 6" /></>,
  save: <path d="M5 3h11l3 3v15H5zM8 3v6h8V3M8 21v-7h8v7" />,
  load: <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />,
  sync: <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>,
  replay: <path d="M4 4v6h6M4.6 15A8 8 0 1 0 6 6.3L4 10" />,
  film: <><rect x="3" y="4" width="18" height="16" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>,
  pill: <><path d="M10 4a5 5 0 0 1 7 7l-6 6a5 5 0 0 1-7-7z" /><path d="M7 11l6 6" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></>,
  cloud: <path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.6 1.5A3.5 3.5 0 0 0 7 18z" />,
  moon: <path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-2 0-3 3 0 4-1 3-2 3-5c0-4-4-7-9-7z" /><path d="M7.5 11h.01M10 7h.01M15 7.5h.01" strokeWidth="3" /></>,
  alert: <path d="M12 4 2.5 20h19zM12 10v4.5M12 17.5h.01" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
};
const Icon = ({ n, s = 22 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">{ICONS[n]}</svg>;

// ── small hooks ──
function useNow(ms = 30000) { const [n, set] = useState(() => new Date()); useEffect(() => { const t = setInterval(() => set(new Date()), ms); return () => clearInterval(t); }, [ms]); return n; }
function useCount(to, ms = 600) {
  const [v, set] = useState(reducedNow() ? to : 0);
  useEffect(() => {
    if (reducedNow()) { set(to); return; }
    let raf, t0 = performance.now();
    const f = t => { const k = clamp01((t - t0) / ms), e = 1 - Math.pow(1 - k, 4); set(Math.round(to * e)); if (k < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return v;
}
// Typewriter with soft cursor ticks (PS2 dialogue convention). Reduced motion: whole line at once.
function useType(text, cps = 42, quiet = false) {
  const [n, set] = useState(reducedNow() ? text.length : 0);
  useEffect(() => {
    if (reducedNow()) { set(text.length); return; }
    set(0); let i = 0;
    const t = setInterval(() => { i++; set(i); if (!quiet && i % 3 === 0 && !/\s/.test(text[i])) sfx('tick'); if (i >= text.length) clearInterval(t); }, 1000 / cps);
    return () => clearInterval(t);
  }, [text]);
  return text.slice(0, n);
}

// Pointer reorder (works on touch; HTML5 drag-and-drop never fires on iOS).
function useReorder(items, onReorder) {
  const [drag, setDrag] = useState(null);
  const refs = useRef({});
  const target = d => {
    if (!d) return -1;
    const r = d.rects[d.from], y = r.top + r.height / 2 + d.dy;
    let to = 0; d.rects.forEach((q, i) => { if (i !== d.from && q.top + q.height / 2 < y) to++; });
    return to;
  };
  const grip = id => ({
    onPointerDown: e => {
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ id, y0: e.clientY, dy: 0, from: items.findIndex(i => i.id === id), rects: items.map(it => refs.current[it.id].getBoundingClientRect()) });
      sfx('tick'); buzz(6);
    },
    onPointerMove: e => { if (drag && drag.id === id) setDrag({ ...drag, dy: e.clientY - drag.y0 }); },
    onPointerUp: () => {
      if (!drag) return; const to = target(drag), from = drag.from; setDrag(null);
      if (to !== from) { const a = items.slice(), [m] = a.splice(from, 1); a.splice(to, 0, m); onReorder(a); sfx('confirm'); }
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: e => {
      const i = items.findIndex(x => x.id === id), j = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1;
      if (j < 0 || j >= items.length) return; e.preventDefault();
      const a = items.slice(), [m] = a.splice(i, 1); a.splice(j, 0, m); onReorder(a); sfx('tick');
    },
  });
  const style = id => {
    if (!drag) return undefined;
    const i = items.findIndex(x => x.id === id), to = target(drag), h = drag.rects[drag.from].height + 8;
    if (id === drag.id) return { transform: `translateY(${drag.dy}px)`, zIndex: 3, transition: 'none' };
    if (drag.from < to && i > drag.from && i <= to) return { transform: `translateY(${-h}px)` };
    if (to < drag.from && i >= to && i < drag.from) return { transform: `translateY(${h}px)` };
    return undefined;
  };
  return { ref: id => el => { if (el) refs.current[id] = el; }, grip, style, dragging: drag && drag.id };
}

// The pink selection light: one reticle that glides to whatever you point at or focus, like
// the console lights that follow you around the menus.
function useFocusLight(scrollRef, innerRef, lightRef, route) {
  useEffect(() => {
    const sc = scrollRef.current, inner = innerRef.current, li = lightRef.current; if (!sc || !inner || !li) return;
    let cur = null;
    const place = el => {
      cur = el; const a = el.getBoundingClientRect(), b = inner.getBoundingClientRect();
      const x = Math.round(a.left - b.left), y = Math.round(a.top - b.top), r = x + Math.round(a.width) - 12, d = y + Math.round(a.height) - 12;
      // Four corner brackets, each moved by transform only (no layout work while it glides).
      [[x, y], [r, y], [x, d], [r, d]].forEach(([px, py], k) => { li.children[k].style.transform = `translate3d(${px}px,${py}px,0)`; });
      li.classList.add('on');
    };
    const pick = e => e.target.closest && e.target.closest('[data-sel]');
    const over = e => { if (e.pointerType !== 'mouse') return; const el = pick(e); if (el && el !== cur && inner.contains(el)) place(el); };
    const down = e => { const el = pick(e); if (el && el !== cur && inner.contains(el)) place(el); };
    const focus = e => { const el = pick(e); if (el && inner.contains(el) && el !== cur) { place(el); if (e.target.matches(':focus-visible')) sfx('tick'); } };
    sc.addEventListener('pointerover', over); sc.addEventListener('pointerdown', down); sc.addEventListener('focusin', focus);
    const ro = new ResizeObserver(() => { if (cur && cur.isConnected) place(cur); else li.classList.remove('on'); }); ro.observe(inner);
    return () => { sc.removeEventListener('pointerover', over); sc.removeEventListener('pointerdown', down); sc.removeEventListener('focusin', focus); ro.disconnect(); };
  }, []);
  useEffect(() => { const li = lightRef.current; if (li) li.classList.remove('on'); }, [route]);
}

// ── shared pieces ──
const Bar = ({ v, tone }) => <span className={'bar' + (tone ? ' ' + tone : '')}><i style={{ '--v': clamp01(v) }} /></span>;
function OnOff({ on, set, label }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="onoff" data-sel onClick={() => { set(!on); sfx('toggle'); buzz(8); }}>
    <span className={on ? 'is' : ''}>On</span><span className={on ? '' : 'is'}>Off</span></button>;
}
function Seg({ value, set, label }) {
  const n = Math.round(value * 10);
  const to = v => { v = Math.max(0, Math.min(10, v)); if (v !== n) { set(v / 10); sfx('tick'); } };
  return <div className="seg" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={10} aria-valuenow={n} data-sel
    onKeyDown={e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); to(n + d); } }}>
    <button type="button" tabIndex={-1} aria-label={`Lower ${label}`} onClick={() => to(n - 1)}><Icon n="left" s={18} /></button>
    <span className="seg-bar">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < n ? 'on' : ''} onClick={() => to(i + 1)} />)}</span>
    <b>{n}</b>
    <button type="button" tabIndex={-1} aria-label={`Raise ${label}`} onClick={() => to(n + 1)}><Icon n="right" s={18} /></button>
  </div>;
}
function Sheet({ title, onClose, children, cls }) {
  const ref = useRef();
  const close = () => { sfx('back'); onClose(); };
  useEffect(() => {
    const x = ref.current.querySelector('.sheet-x'); x && x.focus();
    const k = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  return <div className="sheet-wrap" onPointerDown={e => { if (e.target === e.currentTarget) close(); }}>
    <div className={'sheet slate' + (cls ? ' ' + cls : '')} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
      <header className="sheet-h"><h2>{title}</h2><button className="sheet-x" type="button" aria-label="Close" onClick={close}><Icon n="x" /></button></header>
      <div className="sheet-b">{children}</div>
    </div>
  </div>;
}
const Dialogue = ({ name, children, more }) => <div className="dlg-box"><span className="dlg-name">{name}</span><div className="dlg-body">{children}</div>{more && <span className="dlg-more" aria-hidden="true">▼</span>}</div>;
const Field = ({ label, children }) => <label className="field"><span>{label}</span>{children}</label>;
const Section = ({ title, aside, children, className = '' }) => <section className={'sec ' + className} aria-label={title}><header className="sec-h"><h2>{title}</h2>{aside}</header>{children}</section>;
function Banner({ fx, onDone }) {
  useEffect(() => { sfx({ quest: 'quest', level: 'level', sweep: 'level', save: 'save' }[fx.kind] || 'confirm'); buzz(fx.kind === 'level' ? [20, 40, 60] : 18); const t = setTimeout(onDone, fx.ms || 1500); return () => clearTimeout(t); }, [fx]);
  const n = useCount(fx.xp || 0, 650);
  return <div className={'banner b-' + fx.kind} role="status" aria-live="assertive" onClick={onDone}>
    <div className="banner-in"><b className="banner-t">{fx.title}</b>{fx.name && <span className="banner-n">{fx.name}</span>}{fx.xp ? <span className="banner-xp">+{n} XP</span> : null}{fx.sub && <span className="banner-xp">{fx.sub}</span>}</div>
  </div>;
}
function Toast({ t, onClose }) {
  useEffect(() => { const k = setTimeout(onClose, t.undo ? 4200 : 2400); return () => clearTimeout(k); }, [t]);
  return <div className="toast slate" role="status">{t.text}{t.undo && <button type="button" onClick={() => { t.undo(); onClose(); sfx('back'); }}>Undo</button>}</div>;
}

// ── HOME: the player card ──
function PlayerViewer({ energy = 0 }) {
  const cv = useRef(), en = useRef(energy); en.current = energy;
  const [none, setNone] = useState(() => !RT.file('assets/card.png')); // no Ish pack on this device yet
  useEffect(() => { if (RT.card) RT.card.setEnergy(energy); }, [energy]);
  useEffect(() => {
    if (none) return;
    let api = null, dead = false;
    window.IshAnim.ready().then(m => {
      if (dead) return;
      api = window.IshAnim.mountCard(cv.current, m, { reduced: RT.reduced });
      RT.card = api; api.setEnergy(en.current);
      const st = window.__retro && window.__retro.state;
      if (st && st !== 'done') api.hide();
      else if (RT.pendingReact) { const k = RT.pendingReact; RT.pendingReact = null; setTimeout(() => api.react(k), 450); }
    }).catch(e => { console.error(e); if (!dead) setNone(true); });
    return () => { dead = true; if (api) { api.destroy(); if (RT.card === api) RT.card = null; } };
  }, [none]);
  return <div className={'viewer' + (none ? ' empty' : '')} data-ish-card>
    {none ? <a className="viewer-none" href="#settings" data-sel onClick={() => sfx('confirm')}><b>No character yet</b><span>Import your Ish pack in Options</span></a>
      : <canvas ref={cv} role="img" aria-label="Your character. Drag to turn him, tap for a move." />}
    <span className="viewer-tag">{D.profile.id}</span>{!none && <span className="viewer-hint">Tap · drag</span>}
  </div>;
}
// ── Instrument cluster (round 3): the energy tachometer and the PS2 water bottles ──
// Tach: zones LOW…PEAK on a 240° arc (redline at Peak), a sprung needle, an LCD readout and a
// shift light at Peak. Drag the needle or tap a zone; the five radio buttons under it are the
// accessible control (arrows move, tapping the set level again clears it).
const TACH = { cx: 100, cy: 100, a0: -120, step: 48 };
const tachPt = (deg, r) => [TACH.cx + r * Math.sin(deg * Math.PI / 180), TACH.cy - r * Math.cos(deg * Math.PI / 180)];
const tachArc = (d0, d1, r) => { const [x0, y0] = tachPt(d0, r), [x1, y1] = tachPt(d1, r); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
const levelDeg = n => n ? TACH.a0 + (n - .5) * TACH.step : TACH.a0 - 8;
function Tach({ value, onSet }) {
  const needle = useRef(), svg = useRef(), st = useRef({ x: levelDeg(value), v: 0, goal: levelDeg(value), value, drag: null, raf: 0 });
  const rm = RT.reduced();
  const paint = () => { if (needle.current) needle.current.setAttribute('transform', `rotate(${st.current.x.toFixed(2)} ${TACH.cx} ${TACH.cy})`); };
  const run = () => {
    const S = st.current; if (S.raf) return;
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      const peak = S.value === 5; // from the ref: a loop started at Peak must stop fluttering once the value changes
      const flutter = peak && !S.drag ? Math.sin(now / 27) * 1.3 + Math.sin(now / 41) * .8 : 0;
      const goal = S.goal + flutter;
      if (rm) { S.x = goal; S.v = 0; } else { S.v += (190 * (goal - S.x) - 13 * S.v) * dt; S.x += S.v * dt; }
      paint();
      if (peak || S.drag || Math.abs(goal - S.x) > .05 || Math.abs(S.v) > .05) S.raf = requestAnimationFrame(tick); else S.raf = 0;
    };
    S.raf = requestAnimationFrame(tick);
  };
  useEffect(() => { st.current.goal = levelDeg(value); st.current.value = value; run(); }, [value]);
  useEffect(() => { paint(); return () => cancelAnimationFrame(st.current.raf); }, []);
  const degAt = e => { const r = svg.current.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 200 - TACH.cx, y = (e.clientY - r.top) / r.height * 200 - TACH.cy; return Math.atan2(x, -y) * 180 / Math.PI; };
  const lvAt = d => Math.max(1, Math.min(5, Math.floor((d - TACH.a0) / TACH.step) + 1));
  const pick = n => onSet(n === value ? 0 : n);
  const down = e => { const d = degAt(e); if (Math.abs(d) > 138) return; e.currentTarget.setPointerCapture(e.pointerId); st.current.drag = { x: e.clientX, y: e.clientY, moved: false, d }; run(); };
  const move = e => { const S = st.current; if (!S.drag) return; if (Math.hypot(e.clientX - S.drag.x, e.clientY - S.drag.y) > 6) S.drag.moved = true; if (S.drag.moved) { S.drag.d = Math.max(TACH.a0, Math.min(-TACH.a0, degAt(e))); S.goal = S.drag.d; } };
  const up = () => { const S = st.current, D0 = S.drag; if (!D0) return; S.drag = null; const n = lvAt(D0.d); if (D0.moved) { S.goal = levelDeg(n); onSet(n); } else pick(n); run(); };
  const key = e => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!k) return; e.preventDefault(); const n = Math.max(1, Math.min(5, (value || 3) + (value ? k : 0))); onSet(n); const b = e.currentTarget.querySelectorAll('button')[n - 1]; b && b.focus(); };
  const ticks = [];
  for (let i = 0; i <= 20; i++) { const d = TACH.a0 + i * 12, major = i % 4 === 0, [x0, y0] = tachPt(d, major ? 64 : 68), [x1, y1] = tachPt(d, 78); ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={major ? 'tk maj' : 'tk'} />); }
  return <div className={'tach' + (value === 5 ? ' peak' : '')}>
    <svg ref={svg} viewBox="0 0 200 200" aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { st.current.drag = null; st.current.goal = levelDeg(value); run(); }}>
      <circle cx="100" cy="100" r="97" fill="url(#tc-chrome)" />
      <circle cx="100" cy="100" r="90" fill="url(#tc-chrome2)" />
      <circle cx="100" cy="100" r="85" fill="url(#tc-face)" />
      {D.ENERGY.map((l, i) => { const d0 = TACH.a0 + i * TACH.step + 1.5, d1 = d0 + TACH.step - 3, on = value === i + 1; return <g key={l}>
        <path d={tachArc(d0, d1, 73)} className={'zone z' + (i + 1) + (on ? ' on' : '')} />
        {i === 4 && <path d={tachArc(d0, d1, 73)} className="zone-glow" filter="url(#tc-glow)" />}
        {(() => { const [x, y] = tachPt(d0 + TACH.step / 2 - 1.5, 50); return <text x={x} y={y + 3} className={'zl' + (on ? ' on' : '')} textAnchor="middle">{l}</text>; })()}
      </g>; })}
      {ticks}
      <rect x="80" y="122" width="40" height="5" rx="1" className="shift" />
      <g className="lcd"><rect x="58" y="134" width="84" height="26" rx="3" /><text x="100" y="152" textAnchor="middle" className="lcd-ghost">88888</text><text x="100" y="152" textAnchor="middle" className="lcd-t">{value ? D.ENERGY[value - 1] : 'SET'}</text></g>
      <g ref={needle}>
        <path d="M100 30 L103.2 104 L100 116 L96.8 104 Z" className="ndl-glow" filter="url(#tc-glow)" />
        <path d="M100 30 L103.2 104 L100 116 L96.8 104 Z" className="ndl" />
      </g>
      <circle cx="100" cy="100" r="10" fill="url(#tc-chrome)" /><circle cx="100" cy="100" r="4.5" fill="#120c18" />
      <path d="M22 92 A78 78 0 0 1 178 92 Q100 70 22 92 Z" fill="url(#tc-glare)" />
    </svg>
    <div className="tach-rg" role="radiogroup" aria-label="Energy today" onKeyDown={key}>
      {D.ENERGY.map((l, i) => <button key={l} type="button" role="radio" aria-checked={value === i + 1} tabIndex={(value || 1) === i + 1 ? 0 : -1} onClick={() => pick(i + 1)}>{l}</button>)}
    </div>
  </div>;
}

// Bottles: the WebGL renderer (bottles.js) under three real buttons. Tap a bottle to fill up
// to it; tap the last full one to pour it out. Moving across a bottle sloshes the water.
function Bottles({ count, goal, onSet, tilt }) {
  const cv = useRef(), api = useRef(), lastX = useRef({}), seen = useRef(count), [sweep, setSweep] = useState(0);
  useEffect(() => {
    try { api.current = window.RetroBottles ? window.RetroBottles.mount(cv.current, { goal, count, reduced: RT.reduced() }) : null; } catch (e) { console.error(e); }
    return () => { if (api.current) api.current.destroy(); api.current = null; };
  }, []);
  useEffect(() => {
    if (api.current) api.current.set(count);
    if (seen.current !== count) { const was = seen.current; seen.current = count; if (count >= goal && was < goal) setTimeout(() => setSweep(n => n + 1), RT.reduced() ? 0 : 700); }
  }, [count]);
  useEffect(() => {
    if (!tilt) { if (api.current) api.current.gravity(0); return; }
    const h = e => { const ang = (screen.orientation && screen.orientation.angle) || 0; if (api.current) api.current.gravity(ang || e.gamma == null ? 0 : e.gamma * Math.PI / 180); };
    addEventListener('deviceorientation', h); return () => { removeEventListener('deviceorientation', h); if (api.current) api.current.gravity(0); };
  }, [tilt]);
  return <div className="bot3">
    <canvas ref={cv} aria-hidden="true" />
    <div className="bot3-hit">{Array.from({ length: goal }, (_, i) => <button key={i} type="button" data-sel aria-label={`Bottle ${i + 1}`} aria-pressed={i < count}
      onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(), lx = lastX.current[i]; if (api.current) api.current.poke(i, (e.clientX - r.left) / r.width, lx == null ? 0 : e.clientX - lx); lastX.current[i] = e.clientX; }}
      onPointerLeave={() => { lastX.current[i] = null; if (api.current) api.current.leave(i); }}
      onClick={() => onSet(count === i + 1 ? i : i + 1)}><span className="bot3-n">{i + 1}</span></button>)}</div>
    {sweep > 0 && <i key={'s' + sweep} className="bot3-sweep" aria-hidden="true" />}
    {sweep > 0 && <b key={'p' + sweep} className="bot3-pop" aria-hidden="true">Hydrated</b>}
  </div>;
}
function Cluster({ en, water, wT, act, tilt }) {
  return <section className="cluster" aria-label="Today's gauges">
    <div className="gauge slate"><div className="tabl"><span>Energy</span></div><Tach value={en} onSet={act.setEnergy} /></div>
    <div className="gauge slate"><div className="tabl"><span>Hydration</span><b>{water}/{wT}</b></div><Bottles count={water} goal={wT} onSet={act.setWater} tilt={tilt} /></div>
  </section>;
}

// Player-card controls, read like a fighting game's button prompts (four mono-line shapes).
const GLYPH = {
  circle: <circle cx="12" cy="12" r="7" />,
  tri: <path d="M12 4.5 20 18.5H4Z" />,
  sq: <rect x="5.5" y="5.5" width="13" height="13" />,
  cross: <path d="M6 6l12 12M18 6 6 18" />,
  down: <path d="M12 5v13M6.5 12.5 12 18l5.5-5.5" />,
  up: <path d="M12 19V6M6.5 11.5 12 6l5.5 5.5" />,
  left: <path d="M19 12H6M11.5 6.5 6 12l5.5 5.5" />,
  right: <path d="M5 12h13M12.5 6.5 18 12l-5.5 5.5" />,
};
GLYPH.ci = GLYPH.circle; GLYPH.x = GLYPH.cross;
// Face buttons in the controller's own colours (Ali): ○ pink-red, ✕ blue, △ green, □ pink; arrows lavender.
const GLYPH_TONE = { circle: 'ci', ci: 'ci', cross: 'x', x: 'x', tri: 'tri', sq: 'sq' };
const Glyph = ({ k, s = 16 }) => <svg className={'gl gl-' + (GLYPH_TONE[k] || 'dir')} viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">{GLYPH[k]}</svg>;
function CardBar({ onMoves }) {
  const [zoom, setZoom] = useState(false);
  const c = () => RT.card;
  return <div className="cardbar" role="toolbar" aria-label="Character controls">
    <button type="button" data-sel aria-pressed={zoom} aria-label={zoom ? 'Show full body' : 'Zoom to face'} onClick={() => { const on = c() ? c().zoom() : false; setZoom(on); sfx('clack'); }}><Glyph k="circle" /><span>{zoom ? 'Body' : 'Zoom'}</span></button>
    <button type="button" data-sel aria-label="Turn him" onClick={() => { if (c()) c().turn(); sfx('clack'); }}><Glyph k="cross" /><span>Turn</span></button>
    <button type="button" data-sel aria-label="Play a move" onClick={() => { if (c()) c().play(window.IshClips.AUTO[Math.floor(Math.random() * window.IshClips.AUTO.length)]); }}><Glyph k="tri" /><span>Move</span></button>
    <button type="button" data-sel aria-label="Move list" onClick={() => { sfx('clack'); onMoves(); }}><Glyph k="sq" /><span>List</span></button>
  </div>;
}
function MoveList({ onPick }) {
  const list = RT.card ? RT.card.moves() : (window.IshClips ? window.IshClips.MOVES.map(k => ({ id: k, label: window.IshClips.G[k].label, input: window.IshClips.G[k].input })) : []);
  return <ul className="moves">{list.map(m => <li key={m.id}><button type="button" data-sel onClick={() => onPick(m.id)}>
    <span className="mv-l">{m.label}</span><span className="mv-in">{(m.input || []).map((k, i) => <Glyph key={i} k={k} s={15} />)}</span>
  </button></li>)}</ul>;
}

// ── Home instruments (round 4): one real object per row, a real control under each ──
// Rules: the object is drawn (SVG, CSS 3D or the props.js WebGL), the control under it is a real
// button/checkbox with a label that reads the data; each has a sound + haptic pair and a
// reduced-motion path. Physics only on physical parts (needles, tags, lids, the bar).
// A sprung value for needles: apply(x) paints it; reduced motion snaps.
function useSpring(goal, apply, k = 150, c = 12) {
  const st = useRef({ x: goal, v: 0, raf: 0 });
  useEffect(() => {
    const S = st.current; cancelAnimationFrame(S.raf);
    if (RT.reduced()) { S.x = goal; S.v = 0; apply(goal); return; }
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      S.v += (k * (goal - S.x) - c * S.v) * dt; S.x += S.v * dt; apply(S.x);
      if (Math.abs(goal - S.x) > .02 || Math.abs(S.v) > .02) S.raf = requestAnimationFrame(tick); else { S.x = goal; S.v = 0; apply(goal); }
    };
    S.raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(S.raf);
  }, [goal]);
  useLayoutEffect(() => { apply(st.current.x); }, []);
}
const minsOf = hm => +hm.slice(0, 2) * 60 + +hm.slice(3);
const PRESS = { onPointerDown: e => e.currentTarget.setAttribute('data-down', ''), onPointerUp: e => e.currentTarget.removeAttribute('data-down'), onPointerLeave: e => e.currentTarget.removeAttribute('data-down') };

// Next prayer: a sun arc. Sunrise → sunset is the sky (Dhuhr at the top); Fajr and Isha sit
// below the horizon. Sunrise is Maghrib mirrored about Dhuhr (solar noon): the sample data has
// no sunrise. Beads are the prayers; tap one to mark it prayed. The sky is one clock: it shows
// the time the sun is at. Tapping a prayer (or hovering or focusing it) sends the sun along the
// arc to that prayer's time, and the sky, horizon glow, stars, moon and hills follow it there.
const ARC = { cx: 160, cy: 100, rx: 128, ry: 80, dip: .7, W: 320, H: 184 };
function arcPt(th) { return [ARC.cx - ARC.rx * Math.cos(th), ARC.cy - ARC.ry * Math.sin(th)]; }
function arcTh(m, P) {
  const rise = 2 * P.Dhuhr - P.Maghrib;
  if (m < rise) return -ARC.dip * Math.min(1.25, (rise - m) / Math.max(1, rise - P.Fajr));
  if (m > P.Maghrib) return Math.PI + ARC.dip * Math.min(1.25, (m - P.Maghrib) / Math.max(1, P.Isha - P.Maghrib));
  return Math.PI * (m - rise) / (P.Maghrib - rise);
}
// Sky keys, OKLCH [L, C, H]: zenith z, middle m, horizon o; horizon glow g at strength ga; sun s;
// stars st and moon mo (0..1); ground gr, near hill h1, far hill h2; dashed path alpha pa.
const SKY = {
  night: { z: [.09, .03, 285], m: [.13, .05, 290], o: [.2, .07, 300], g: [.4, .1, 300], ga: .06, s: [.8, .08, 60], st: 1, mo: 1, gr: [.08, .025, 295], h1: [.12, .035, 295], h2: [.1, .03, 295], pa: .5 },
  fajr: { z: [.16, .06, 282], m: [.27, .09, 300], o: [.48, .13, 12], g: [.66, .15, 40], ga: .55, s: [.85, .12, 60], st: .55, mo: .8, gr: [.11, .03, 295], h1: [.15, .04, 300], h2: [.13, .035, 298], pa: .5 },
  rise: { z: [.32, .1, 285], m: [.52, .13, 330], o: [.78, .13, 55], g: [.86, .14, 70], ga: .8, s: [.93, .14, 78], st: 0, mo: .15, gr: [.15, .04, 300], h1: [.21, .05, 305], h2: [.18, .045, 302], pa: .6 },
  dhuhr: { z: [.46, .14, 266], m: [.59, .12, 270], o: [.76, .07, 292], g: [.95, .05, 95], ga: .2, s: [.97, .06, 95], st: 0, mo: 0, gr: [.2, .05, 295], h1: [.28, .06, 300], h2: [.24, .055, 298], pa: .75 },
  asr: { z: [.42, .13, 272], m: [.57, .11, 302], o: [.79, .1, 65], g: [.88, .13, 75], ga: .45, s: [.93, .13, 80], st: 0, mo: 0, gr: [.19, .05, 300], h1: [.26, .06, 312], h2: [.22, .055, 306], pa: .7 },
  maghrib: { z: [.22, .1, 292], m: [.44, .19, 345], o: [.68, .19, 38], g: [.76, .18, 45], ga: .85, s: [.8, .17, 45], st: .1, mo: .25, gr: [.12, .04, 315], h1: [.17, .06, 335], h2: [.14, .05, 322], pa: .6 },
  isha: { z: [.1, .035, 285], m: [.15, .055, 290], o: [.25, .08, 305], g: [.45, .12, 330], ga: .14, s: [.8, .08, 60], st: .9, mo: 1, gr: [.09, .028, 295], h1: [.13, .038, 298], h2: [.11, .032, 296], pa: .5 },
};
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixLch = (a, b, t) => { let dh = b[2] - a[2]; if (dh > 180) dh -= 360; if (dh < -180) dh += 360; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + dh * t]; };
const lch = (c, a = 1) => `oklch(${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(1)}${a < 1 ? ' / ' + a.toFixed(3) : ''})`;
// The sky at minute m: the keys sit at the prayer times (plus sunrise and full night either side).
function skyAt(m, P) {
  const rise = 2 * P.Dhuhr - P.Maghrib;
  const K = [[P.Fajr - 50, 'night'], [P.Fajr, 'fajr'], [rise, 'rise'], [rise + 70, 'dhuhr'], [P.Dhuhr, 'dhuhr'], [P.Asr, 'asr'],
    [P.Maghrib, 'maghrib'], [P.Isha, 'isha'], [P.Isha + 90, 'night']].sort((a, b) => a[0] - b[0]);
  let i = 0; while (i < K.length - 2 && m > K[i + 1][0]) i++;
  const [ma, ka] = K[i], [mb, kb] = K[i + 1], t = sstep(ma, Math.max(ma + 1, mb), m), A = SKY[ka], B = SKY[kb], o = {};
  for (const k in A) o[k] = Array.isArray(A[k]) ? mixLch(A[k], B[k], t) : A[k] + (B[k] - A[k]) * t;
  return o;
}
function PrayerArc({ pc, act, now }) {
  const list = (D.prayers || []).map(([n, t]) => ({ n, t, m: minsOf(t) })), ok = list.length === 5;
  const P = {}; list.forEach(p => { P[p.n] = p.m; });
  const mins = now.getHours() * 60 + now.getMinutes(), nx = list.find(p => p.m > mins), done = list.filter(p => pc[p.n]).length;
  const [flash, setFlash] = useState({});
  const thNow = ok ? arcTh(mins, P) : 0, [nX, nY] = arcPt(thNow);
  const path = (a, b) => { const pts = []; for (let i = 0; i <= 48; i++) pts.push(arcPt(a + (b - a) * i / 48).map(v => v.toFixed(1)).join(',')); return pts.join(' '); };
  const th0 = -ARC.dip * 1.25, th1 = Math.PI + ARC.dip * 1.25;
  const left = nx ? nx.m - mins : 0, lcd = !ok ? 'NO TIMES' : nx ? `${nx.n} ${left >= 60 ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : left + 'M'}` : done === 5 ? 'ALL PRAYED' : 'DAY DONE';
  // The sky clock. v = the minute the sky shows, w = its velocity; it springs (critically damped,
  // no overshoot) to the hovered/focused/pressed prayer, else the last tapped one, else now.
  const R = useRef({}), ref = k => el => { R.current[k] = el; };
  const S = useRef({ v: null, w: 0, hov: null, sel: null, raf: 0, last: 0 });
  const live = useRef({}); live.current = { mins, P, ok };
  const paint = v => {
    const r = R.current, { P, mins, ok } = live.current; if (!r.z) return;
    if (!ok) { const k = SKY.night; r.z.style.stopColor = lch(k.z); r.m.style.stopColor = lch(k.m); r.o.style.stopColor = lch(k.o); r.glow.style.opacity = 0; r.stars.style.opacity = .6; r.moon.style.opacity = 1; r.ground.style.fill = lch(k.gr, .93); r.h1.style.fill = lch(k.h1); r.h2.style.fill = lch(k.h2); return; }
    const k = skyAt(v, P), th = arcTh(v, P), [x, y] = arcPt(th), alt = Math.sin(th);
    r.z.style.stopColor = lch(k.z); r.m.style.stopColor = lch(k.m); r.o.style.stopColor = lch(k.o);
    r.glow.setAttribute('cx', Math.min(300, Math.max(20, x)).toFixed(1)); r.glow.style.opacity = k.ga.toFixed(3); r.g0.style.stopColor = r.g1.style.stopColor = lch(k.g);
    const up = sstep(-.3, .06, alt), big = 1 + .2 * (1 - sstep(0, .45, alt));
    r.sun.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${big.toFixed(3)})`); r.sun.style.opacity = up.toFixed(3);
    r.sunP.style.fill = lch(k.s); r.s0.style.stopColor = r.s1.style.stopColor = lch(k.s);
    r.under.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); r.under.style.opacity = (1 - sstep(-.16, 0, alt)).toFixed(3);
    r.stars.style.opacity = k.st.toFixed(3); r.moon.style.opacity = k.mo.toFixed(3);
    r.ground.style.fill = lch(k.gr, .93); r.h1.style.fill = lch(k.h1); r.h2.style.fill = lch(k.h2);
    r.path.style.stroke = lch([.92, .03, 300], k.pa);
    r.now.style.opacity = sstep(8, 30, Math.abs(v - mins)).toFixed(3);
  };
  const aim = () => { const s = S.current; return s.hov ?? s.sel ?? live.current.mins; };
  const run = () => {
    const s = S.current; if (!live.current.ok) { paint(0); return; }
    if (s.v === null || RT.reduced()) { s.v = aim(); s.w = 0; paint(s.v); return; }
    if (s.raf) return;
    s.last = performance.now();
    const step = t => {
      const dt = Math.min(.05, Math.max(0, (t - s.last) / 1000)), W = 8.5, to = aim(); s.last = t;
      s.w += (W * W * (to - s.v) - 2 * W * s.w) * dt; s.v += s.w * dt;
      if (Math.abs(to - s.v) < .3 && Math.abs(s.w) < 2) { s.v = to; s.w = 0; s.raf = 0; paint(to); return; }
      paint(s.v); s.raf = requestAnimationFrame(step);
    };
    s.raf = requestAnimationFrame(step);
  };
  useLayoutEffect(run);
  useEffect(() => () => cancelAnimationFrame(S.current.raf), []);
  const look = m => { S.current.hov = m; run(); };
  const tap = p => {
    const on = !pc[p.n]; act.togglePrayer(p.n);
    if (on) setFlash(f => ({ ...f, [p.n]: (f[p.n] || 0) + 1 }));
    S.current.sel = p.m; run();
  };
  return <section className="inst parc slate" aria-label="Prayers">
    <div className="inst-h"><span className="tabl"><span>Next prayer</span><b>{done}/5</b></span>
      <span className="lcd-chip" role="timer" aria-label={nx ? `${nx.n} at ${to12(nx.t)}, in ${Math.floor(left / 60)} hours ${left % 60} minutes` : lcd}>{lcd}</span></div>
    <div className="parc-stage">
      <svg viewBox={`0 0 ${ARC.W} ${ARC.H}`} aria-hidden="true">
        <defs>
          <linearGradient id="pa-sky" x1="0" y1="0" x2="0" y2={ARC.cy} gradientUnits="userSpaceOnUse">
            <stop ref={ref('z')} offset="0" /><stop ref={ref('m')} offset=".55" /><stop ref={ref('o')} offset="1" /></linearGradient>
          <radialGradient id="pa-glowG" cx=".5" cy=".5" r=".5"><stop ref={ref('g0')} offset="0" /><stop ref={ref('g1')} offset="1" stopOpacity="0" /></radialGradient>
          <radialGradient id="pa-chrome" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#fdfaff" /><stop offset=".35" stopColor="#b9aecb" /><stop offset=".7" stopColor="#4a405a" /><stop offset="1" stopColor="#c9bfd8" /></radialGradient>
          <radialGradient id="pa-pink" cx=".35" cy=".3" r=".75"><stop offset="0" stopColor="#ffe3f1" /><stop offset=".4" stopColor="#ff5fae" /><stop offset=".8" stopColor="#9b1c5c" /><stop offset="1" stopColor="#ff8cc6" /></radialGradient>
          <radialGradient id="pa-sunG" cx=".5" cy=".5" r=".5"><stop ref={ref('s0')} offset="0" stopOpacity=".9" /><stop ref={ref('s1')} offset=".45" stopOpacity=".35" /><stop offset="1" stopColor="#ffb36b" stopOpacity="0" /></radialGradient>
          <filter id="pa-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" /></filter>
          <clipPath id="pa-clip"><rect x="0" y="0" width={ARC.W} height={ARC.H} rx="6" /></clipPath>
        </defs>
        <g clipPath="url(#pa-clip)">
          <rect width={ARC.W} height={ARC.H} fill="url(#pa-sky)" />
          <ellipse ref={ref('glow')} className="pa-hglow" cy={ARC.cy} rx="150" ry="58" fill="url(#pa-glowG)" />
          <g ref={ref('stars')} className="pa-stars">{[[34, 22], [70, 48], [112, 16], [200, 30], [236, 12], [276, 44], [150, 52], [300, 20], [18, 60], [254, 66]].map(([x, y], i) => <rect key={i} x={x} y={y} width="2" height="2" />)}</g>
          <path ref={ref('moon')} className="pa-moon" d="M58 22a13 13 0 1 0 14 18a10 10 0 1 1 -14 -18z" />
          {ok && <g ref={ref('sun')} className="pa-sun"><circle r="28" fill="url(#pa-sunG)" /><polygon ref={ref('sunP')} points="0,-9 6.4,-6.4 9,0 6.4,6.4 0,9 -6.4,6.4 -9,0 -6.4,-6.4" /></g>}
          <rect ref={ref('ground')} className="pa-ground" x="0" y={ARC.cy} width={ARC.W} height={ARC.H - ARC.cy} />
          <polygon ref={ref('h2')} className="pa-hill b" points={`0,${ARC.cy} 30,${ARC.cy - 9} 58,${ARC.cy - 3} 96,${ARC.cy - 14} 130,${ARC.cy - 4} 160,${ARC.cy} 0,${ARC.cy}`} />
          <polygon ref={ref('h1')} className="pa-hill" points={`170,${ARC.cy} 204,${ARC.cy - 6} 236,${ARC.cy - 15} 262,${ARC.cy - 5} 300,${ARC.cy - 11} 320,${ARC.cy - 4} 320,${ARC.cy} 170,${ARC.cy}`} />
          <line className="pa-hz" x1="0" y1={ARC.cy} x2={ARC.W} y2={ARC.cy} />
          <polyline ref={ref('path')} points={path(th0, th1)} className="pa-path" />
          {ok && <polyline points={path(th0, thNow)} className="pa-past" />}
          {ok && <circle ref={ref('now')} className="pa-now" cx={nX.toFixed(1)} cy={nY.toFixed(1)} r="3.4" />}
          {ok && <g ref={ref('under')} className="pa-sun under"><polygon points="0,-7 5,-5 7,0 5,5 0,7 -5,5 -7,0 -5,-5" /></g>}
          {ok && list.map(p => {
            const [x, y] = arcPt(arcTh(p.m, P)), on = !!pc[p.n], past = p.m <= mins, isNext = nx && nx.n === p.n;
            const lft = p.n === 'Dhuhr' || x < ARC.cx, tx = lft ? x + 15 : x - 15, anc = lft ? 'start' : 'end';
            return <g key={p.n} className={'pa-bead' + (on ? ' done' : past ? ' missed' : '') + (isNext ? ' next' : '')}>
              {(isNext || (past && !on)) && <circle className="ring" cx={x} cy={y} r="14" />}
              {on && <circle cx={x} cy={y} r="11" className="halo" filter="url(#pa-glow)" />}
              <circle className="core" cx={x} cy={y} r="10" fill={on ? 'url(#pa-pink)' : 'url(#pa-chrome)'} />
              {on && <path className="pa-check" d={`M${x - 4.2} ${y + .3}l2.8 2.8l5.6 -5.8`} />}
              {flash[p.n] ? <circle key={flash[p.n]} className="pa-flash" cx={x} cy={y} r="10" /> : null}
              <text x={tx} y={y - 1} textAnchor={anc} className="pa-name">{p.n}</text>
              <text x={tx} y={y + 10} textAnchor={anc} className="pa-time">{to12(p.t)}</text>
            </g>;
          })}
        </g>
      </svg>
      {ok && <div className="parc-hit" role="group" aria-label="Mark a prayer as prayed"
        onPointerLeave={e => { if (e.pointerType === 'mouse') look(null); }}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) look(null); }}>{list.map(p => {
        const [x, y] = arcPt(arcTh(p.m, P)), on = !!pc[p.n];
        return <button key={p.n} type="button" role="checkbox" aria-checked={on} data-sel style={{ left: (x / ARC.W * 100) + '%', top: (y / ARC.H * 100) + '%' }}
          aria-label={`${p.n}, ${to12(p.t)}`} onClick={() => tap(p)} {...PRESS}
          onPointerEnter={e => { if (e.pointerType === 'mouse') look(p.m); }}
          onPointerDown={e => { PRESS.onPointerDown(e); look(p.m); }}
          onPointerCancel={() => look(null)} onFocus={() => look(p.m)} />;
      })}</div>}
    </div>
    <div className="parc-side" aria-hidden="true">{nx ? <><small>Next</small><b>{nx.n}</b><span>{to12(nx.t)}</span><span className="ps-in">in {Math.floor(left / 60)} h {left % 60} min</span></>
      : <><small>Today</small><b>{done === 5 ? 'All prayed' : 'Day done'}</b></>}<hr /><span>{done} of 5 prayed</span></div>
    {!ok && <p className="inst-note">Times unavailable. They come back when the prayer times load.</p>}
  </section>;
}

// Today's mission: a PS2 muscle map (front and back) with today's split lit, and a barbell on a
// rack. Hold to lift (600 ms) checks in; release early and the bar drops back onto the hooks.
// Enter or Space checks in at once. Checked in → tap asks before undoing.
// Gradients and filters shared by every chrome instrument (tachometer, fuel gauge, scale): defined
// once, so a page can draw a gauge without Home's tachometer on screen.
const SvgDefs = () => <svg className="svg-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
        <linearGradient id="tc-chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbf7ff" /><stop offset=".28" stopColor="#b8acc9" /><stop offset=".5" stopColor="#4d435c" /><stop offset=".62" stopColor="#d9d0e6" /><stop offset="1" stopColor="#2b2435" /></linearGradient>
        <linearGradient id="tc-chrome2" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#f3edfa" /><stop offset=".45" stopColor="#6b607a" /><stop offset="1" stopColor="#1d1825" /></linearGradient>
        <radialGradient id="tc-face" cx=".5" cy=".42" r=".6"><stop offset="0" stopColor="#2d2139" /><stop offset=".8" stopColor="#130d1a" /><stop offset="1" stopColor="#0a070e" /></radialGradient>
        <linearGradient id="tc-glare" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".2" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <filter id="tc-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" /></filter>
</defs></svg>;
const SPLIT_MUSCLES = {
  'Chest / Back / Shoulders': ['chest', 'delts', 'lats', 'traps'],
  'Legs / Biceps / Triceps': ['quads', 'hams', 'glutes', 'calves', 'biceps', 'triceps'],
  Push: ['chest', 'delts', 'triceps'], Pull: ['lats', 'traps', 'biceps', 'forearms'], Legs: ['quads', 'hams', 'glutes', 'calves'],
};
// Left half of each figure on a 100 × 186 grid (mirrored for the right); 'c' = centred, not mirrored.
const MUSCLES = {
  front: [['skin', '43,8 50,4 57,8 58,20 50,28 42,20', 'c'], ['skin', '45,27 55,27 56,34 44,34', 'c'], ['traps', '44,31 37,37 45,36'],
    ['delts', '37,36 29,39 25,51 31,55 36,44'], ['chest', '37,38 49,38 49,47 35,46'], ['chest', '35,46 49,47 49,56 40,58 33,52'],
    ['biceps', '25,53 31,56 30,69 24,71 22,63'], ['forearms', '22,72 29,71 27,89 21,90 19,81'], ['skin', '19,91 26,90 25,98 19,98'],
    ['abs', '42,58 49,58 49,66 42,66'], ['abs', '42,67 49,67 49,75 42,75'], ['abs', '43,76 49,76 49,85 44,84'], ['obliques', '34,55 41,59 41,80 36,78 33,66'],
    ['hips', '36,80 43,86 49,92 49,97 36,95'], ['quads', '32,96 40,98 40,132 34,126'], ['quads', '40,98 49,98 47,128 40,134'],
    ['skin', '35,134 47,131 46,140 36,140'], ['calves', '35,141 46,141 44,170 39,172 35,158'], ['skin', '37,173 45,172 46,180 35,181']],
  back: [['skin', '43,8 50,4 57,8 58,20 50,28 42,20', 'c'], ['skin', '45,27 55,27 56,32 44,32', 'c'], ['traps', '44,30 50,29 56,30 61,37 50,52 39,37', 'c'],
    ['delts', '38,36 29,39 25,51 31,54 36,44'], ['lats', '36,42 48,54 49,70 41,76 34,62 33,48'], ['lowback', '42,72 49,71 49,85 43,85'],
    ['triceps', '25,52 31,55 31,68 24,71 22,62'], ['forearms', '22,72 29,71 27,89 21,90 19,81'], ['skin', '19,91 26,90 25,98 19,98'],
    ['obliques', '33,64 40,77 42,86 35,84 33,72'], ['glutes', '35,86 49,86 49,102 37,103 33,95'], ['hams', '33,104 49,104 47,131 40,134 34,126'],
    ['skin', '35,134 47,131 46,140 36,140'], ['calves', '35,141 46,141 46,156 41,168 35,158'], ['skin', '37,170 45,169 46,180 35,181']],
};
function MuscleMap({ lit, rest }) {
  const fig = (set, dx) => <g transform={`translate(${dx} 0)`}>{set.flatMap(([id, pts, c], i) => {
    const cls = 'mm' + (id === 'skin' ? ' skin' : '') + (lit.includes(id) ? ' on' : '') + (i % 2 ? ' f2' : '');
    return c ? [<polygon key={i} points={pts} className={cls} />] : [<polygon key={i} points={pts} className={cls} />, <polygon key={i + 'm'} points={pts} className={cls + ' mir'} transform="matrix(-1 0 0 1 100 0)" />];
  })}</g>;
  return <svg className={'mmap' + (rest ? ' rest' : '')} viewBox="0 0 206 186" aria-hidden="true">
    <defs><filter id="mm-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2" /></filter></defs>
    {!rest && lit.length > 0 && <g className="mm-glow" filter="url(#mm-glow)">{['front', 'back'].map((k, j) => <g key={k} transform={`translate(${j * 106} 0)`}>{MUSCLES[k].filter(m => lit.includes(m[0])).flatMap(([id, pts, c], i) => c ? [<polygon key={i} points={pts} />] : [<polygon key={i} points={pts} />, <polygon key={i + 'm'} points={pts} transform="matrix(-1 0 0 1 100 0)" />])}</g>)}</g>}
    {fig(MUSCLES.front, 0)}{fig(MUSCLES.back, 106)}
  </svg>;
}
// Home shows today's; Health shows it on the bench (`bench`): any day up to today, with the split
// cartridges (the app's "Choose split": it changes only that day) and no links out.
function Mission({ act, go, di, att, day = D.today, bench }) {
  const T = D.today, isT = day === T, rest = di.type === 'rest', split = di.split, lit = rest ? [] : (SPLIT_MUSCLES[split] || []);
  const cv = useRef(), api = useRef(), hold = useRef(0), doneAt = useRef(0), was = useRef(att), wasDay = useRef(day), btn = useRef();
  const [p, setP] = useState(0), [ask, setAsk] = useState(false), [noGL, setNoGL] = useState(false), [stampK, setStampK] = useState(0), [still, setStill] = useState(false);
  useEffect(() => {
    try { api.current = window.RetroProps ? window.RetroProps.mount(cv.current, 'barbell', { reduced: RT.reduced(), locked: att, rest, onImpact: v => { sfx('clank', .25 + v * .5); buzz(8); } }) : null; } catch (e) { console.error(e); }
    if (!api.current) setNoGL(true);
    return () => { cancelAnimationFrame(hold.current); if (api.current) api.current.destroy(); api.current = null; };
  }, []);
  useEffect(() => { if (api.current) api.current.set({ rest }); }, [rest]);
  useEffect(() => { // checked in or undone elsewhere (Health page): follow it
    if (wasDay.current !== day) { wasDay.current = day; was.current = att; setAsk(false); setStill(true); if (api.current) att ? api.current.lock() : api.current.unlock(); return; } // another day: no stamp
    if (was.current === att) return; was.current = att;
    if (api.current) att ? api.current.lock() : api.current.unlock();
    if (att) { setStill(false); setStampK(k => k + 1); } else setAsk(false);
  }, [att, day]);
  const finish = () => {
    hold.current = 0; doneAt.current = Date.now(); setP(0);
    sfx('clank', 1); buzz([30, 30, 50]); act.toggleAttend(day);
  };
  const begin = e => {
    if (att || rest || hold.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ }
    const t0 = performance.now(); let lastR = 0;
    const tick = now => {
      const q = Math.min(1, (now - t0) / 600); setP(q); if (api.current) api.current.lift(q);
      if (now - lastR > 120) { sfx('rattle', .45 + q * .55); lastR = now; }
      if (q >= 1) { finish(); return; }
      hold.current = requestAnimationFrame(tick);
    };
    buzz(6); hold.current = requestAnimationFrame(tick);
  };
  const cancel = () => { if (!hold.current) return; cancelAnimationFrame(hold.current); hold.current = 0; setP(0); if (api.current) api.current.drop(); else sfx('clank', .3); };
  const click = e => {
    if (Date.now() - doneAt.current < 500) return;
    if (att) { setAsk(true); sfx('confirm'); return; }
    if (e.detail === 0) finish(); // Enter / Space: no hold needed from the keyboard
  };
  const undo = () => { act.toggleAttend(day); setAsk(false); setTimeout(() => btn.current && btn.current.focus(), 0); };
  const label = rest ? 'Rest day' : split || (bench ? 'No split set' : 'Pick today\'s split'), title = isT ? 'Today\'s mission' : `Mission · ${fmtDay(day)}`;
  return <section className={'inst mission slate' + (rest ? ' rest' : '') + (bench ? ' bench' : '')} aria-label={title}>
    <div className="inst-h"><span className="tabl"><span>{title}</span><b>{rest ? 'Rest' : 'Gym'}</b></span></div>
    {bench ? <div className="mm-btn" role="img" aria-label={rest ? 'Rest day' : `${label}: ${lit.join(', ') || 'no muscles set'}`}><MuscleMap lit={lit} rest={rest} /></div>
      : <button type="button" className="mm-btn" data-sel onClick={() => { sfx('confirm'); go('health'); }} aria-label={`${label}. Open training`}><MuscleMap lit={lit} rest={rest} /></button>}
    <div className="ms-bar">
      <canvas ref={cv} aria-hidden="true" />
      {noGL && <div className="ms-nogl" aria-hidden="true"><i /><b /><b /></div>}
      {att && !rest && <b key={stampK} className={'ms-stamp' + (still ? ' still' : '')} aria-hidden="true">Checked in</b>}
    </div>
    <div className="ms-info">
      <span className="ms-split">{label}</span>
      <span className="ms-sub">{rest ? 'Recover: stretch, walk, sleep early' : !split ? `No split set for ${isT ? 'today' : 'this day'}` : att ? 'Checked in · +40 XP' : 'Not checked in yet'}</span>
    </div>
    <div className="ms-act">
      {rest ? (bench ? null : <button type="button" className="pxbtn" data-sel onClick={() => { sfx('confirm'); go('health'); }}>Open training</button>)
        : !split ? (bench ? <span className="inst-note">Pick a split below.</span> : <button type="button" className="pxbtn hot" data-sel onClick={() => { sfx('confirm'); go('health'); }}>Pick today's split</button>)
          : ask ? <div className="ms-ask" role="group" aria-label="Undo check-in?"><span>Undo check-in?</span>
            <button type="button" className="pxbtn danger" data-sel onClick={undo} autoFocus>Undo</button>
            <button type="button" className="pxbtn" data-sel onClick={() => { setAsk(false); sfx('back'); setTimeout(() => btn.current && btn.current.focus(), 0); }}>Keep</button></div>
            : <button ref={btn} type="button" className={'pxbtn lift' + (att ? ' hot' : '') + (p > 0 ? ' holding' : '')} data-sel aria-pressed={att} style={{ '--p': p }}
              aria-label={(att ? 'Checked in at the gym' : 'Check in at the gym') + (isT ? '' : `, ${fmtDay(day)}`) + (att ? '. Activate to undo.' : '. Press and hold, or press Enter.')}
              onPointerDown={begin} onPointerUp={cancel} onPointerCancel={cancel} onLostPointerCapture={cancel} onClick={click} onContextMenu={e => e.preventDefault()}>
              <i className="lift-fill" aria-hidden="true" />
              <svg className="lift-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" className="bg" /><circle cx="12" cy="12" r="9" className="fg" pathLength="100" style={{ strokeDashoffset: 100 - (att ? 100 : p * 100) }} /></svg>
              <span>{att ? 'Checked in' : p > 0 ? 'Lifting' : 'Hold to check in'}</span>
            </button>}
    </div>
    {bench && <div className="ms-carts" role="group" aria-label={`Split for ${isT ? 'today' : fmtDay(day)}`}>{[...D.GYM_CHOICES, 'Rest'].map(c => { const on = c === 'Rest' ? rest : split === c;
      return <button key={c} type="button" aria-pressed={on} className={'mc-cart' + (on ? ' on' : '')} data-sel onClick={() => { if (on) return; act.setSplit(day, c, true); sfx('clack'); buzz(8); }}>
        <span className="mc-ridge" aria-hidden="true" /><span className="mc-lbl">{c}</span></button>; })}</div>}
  </section>;
}

// Quests: the dog tags moved to the Habits page (QuestBoard, round 7).

// Stack: a pill organizer, AM and PM rows of translucent pink compartments. Open a lid = taken
// (the capsule pops out); close it to undo. All taken → the latch clicks shut.
function PillBox({ s, act, go }) {
  const T = D.today, sc = s.suppChecked[T] || {};
  const rows = [['morning', 'AM'], ['evening', 'PM']].map(([t, l]) => [l, s.supps.filter(x => x.time === t)]).filter(r => r[1].length);
  const all = s.supps.length > 0 && s.supps.every(x => sc[x.id]), done = s.supps.filter(x => sc[x.id]).length;
  const tap = x => {
    const on = !sc[x.id]; act.toggleSupp(x, true); sfx('lid'); if (on) sfx('pills', 0, .05); buzz(on ? 8 : 5);
    if (on && s.supps.every(y => y.id === x.id || sc[y.id])) setTimeout(() => { sfx('clack'); buzz([10, 30, 10]); act.react('stack'); }, 240);
  };
  const idx = x => s.supps.indexOf(x);
  return <section className="inst pbox slate" aria-label="Stack">
    <div className="inst-h"><span className="tabl"><span>Stack</span><b>{done}/{s.supps.length}</b></span>{all && <span className="inst-ok">All taken</span>}</div>
    {s.supps.length ? <div className={'pb-case' + (all ? ' shut' : '')}>
      <div className="pb-rows">{rows.map(([l, xs]) => <div key={l} className="pb-row">
        <span className="pb-t" aria-hidden="true">{l}</span>
        <ul className="pb-cells" style={{ '--n': Math.max(3, Math.min(4, xs.length)) }} aria-label={l === 'AM' ? 'Morning' : 'Evening'}>{xs.map(x => <li key={x.id} className="pb-cell">
          <button type="button" role="checkbox" aria-checked={!!sc[x.id]} className="pb-btn" data-sel aria-label={`${x.name}, ${x.dose}, ${l === 'AM' ? 'morning' : 'evening'}`} onClick={() => tap(x)}>
            <span className="pb-tray" aria-hidden="true"><i className={'pb-pill c' + (idx(x) % 5)} /><svg className="pb-ok" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
            <span className="pb-lid" aria-hidden="true" />
          </button>
          <span className="pb-n" aria-hidden="true">{x.name}</span><span className="pb-d" aria-hidden="true">{x.dose}</span>
        </li>)}</ul>
      </div>)}</div>
      <span className="pb-latch" aria-hidden="true"><i /></span>
    </div> : <div className="inst-foot"><span className="inst-note">Add your stack to see it here.</span><button type="button" className="pxbtn" data-sel onClick={() => { sfx('confirm'); go('stack'); }}>Add your stack</button></div>}
  </section>;
}

// Fuel: a fuel gauge (kcal from E to F, an overfill zone past F) and a segmented protein tank.
// The gauge opens Health; the pump handle opens a quick-add of favourites.
const FUEL = { cx: 100, cy: 96, a0: -66, a1: 66, over: 86 };
const fuelDeg = (k, t) => { const f = k / Math.max(1, t); return f <= 1 ? FUEL.a0 + f * (FUEL.a1 - FUEL.a0) : Math.min(FUEL.over, FUEL.a1 + (f - 1) / .25 * (FUEL.over - FUEL.a1)); };
const fuelPt = (deg, r) => [FUEL.cx + r * Math.sin(deg * Math.PI / 180), FUEL.cy - r * Math.cos(deg * Math.PI / 180)];
const fuelArc = (d0, d1, r) => { const [x0, y0] = fuelPt(d0, r), [x1, y1] = fuelPt(d1, r); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
// The fuel gauge face (kcal from E to F, an overfill zone past F) with its sprung needle; Home's
// Fuel and Health's Fuel both draw it.
function FuelDial({ kcal, tgt }) {
  const deg = fuelDeg(kcal, tgt), over = kcal > tgt, ndl = useRef(), prev = useRef(deg);
  useSpring(deg, x => { if (ndl.current) ndl.current.setAttribute('transform', `rotate(${x.toFixed(2)} ${FUEL.cx} ${FUEL.cy})`); }, 110, 10);
  useEffect(() => { // fuel ticks while the needle climbs
    const d = deg - prev.current; prev.current = deg; if (d <= 0) return;
    const n = Math.min(8, Math.max(1, Math.round(d / 7))), ts = []; for (let i = 0; i < n; i++) ts.push(setTimeout(() => sfx('tick'), 140 + i * 60));
    return () => ts.forEach(clearTimeout);
  }, [deg]);
  const ticks = []; for (let i = 0; i <= 8; i++) { const d = FUEL.a0 + i * (FUEL.a1 - FUEL.a0) / 8, maj = i % 2 === 0, [x0, y0] = fuelPt(d, maj ? 62 : 67), [x1, y1] = fuelPt(d, 74); ticks.push(<line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={maj ? 'tk maj' : 'tk'} />); }
  const lab = (t, d) => { const [x, y] = fuelPt(d, 51); return <text x={x} y={y + 4} textAnchor="middle" className="fg-l">{t}</text>; };
  return <svg className={'fg-g' + (over ? ' over' : '')} viewBox="0 0 200 140" aria-hidden="true">
    <defs><linearGradient id="fg-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b2037" /><stop offset="1" stopColor="#0c0812" /></linearGradient></defs>
    <path d="M6 136V96A94 94 0 0 1 194 96V136Z" fill="url(#tc-chrome)" />
    <path d="M13 130V96A87 87 0 0 1 187 96V130Z" fill="url(#tc-chrome2)" />
    <path d="M18 125V96A82 82 0 0 1 182 96V125Z" fill="url(#fg-face)" />
    <path d={fuelArc(FUEL.a0, FUEL.a1, 74)} className="fg-track" />
    <path d={fuelArc(FUEL.a1 + 1.5, FUEL.over + 2, 72)} className="fg-over" />
    {ticks}{lab('E', FUEL.a0)}{lab('½', 0)}{lab('F', FUEL.a1)}
    <g className="fg-pump" transform="translate(36 96)"><path d="M0 -12h9v14h-9z M2 -10h5v4h-5z M9 -9l4 2v8a2 2 0 0 0 4 0v-9l-3 -4" /></g>
    <g className="lcd"><rect x="64" y="104" width="72" height="20" rx="3" /><text x="100" y="118.5" textAnchor="middle" className="lcd-t">{kcal ? kcal.toLocaleString() + ' KCAL' : 'EMPTY'}</text></g>
    <g ref={ndl}>
      <path d="M100 26 L102.8 92 L100 104 L97.2 92 Z" className="ndl-glow" filter="url(#tc-glow)" />
      <path d="M100 26 L102.8 92 L100 104 L97.2 92 Z" className="ndl" />
    </g>
    <circle cx="100" cy="96" r="8" fill="url(#tc-chrome)" /><circle cx="100" cy="96" r="3.5" fill="#120c18" />
  </svg>;
}
function FuelGauge({ s, go, open }) {
  const T = D.today, meals = s.meals[T] || [], kcal = Math.round(sum(meals, m => mealMacro(m, 'calories'))), prot = Math.round(sum(meals, m => mealMacro(m, 'protein')));
  const tg = targetsFor(s, T), tgt = tg.cal, pT = tg.prot, over = kcal > tgt, segs = Math.max(0, Math.min(10, Math.round(prot / Math.max(1, pT) * 10)));
  return <section className="inst fuel slate" aria-label="Fuel">
    <div className="inst-h"><span className="tabl"><span>Fuel</span><b>{kcal.toLocaleString()}/{tgt.toLocaleString()}</b></span></div>
    <button type="button" className="fg-dial" data-sel onClick={() => { sfx('confirm'); go('health'); }}
      aria-label={`Fuel: ${kcal} of ${tgt} calories, protein ${prot} of ${pT} grams. Open nutrition`}>
      <FuelDial kcal={kcal} tgt={tgt} />
      <span className="fg-tank" aria-hidden="true">
        <span className="fg-cells">{Array.from({ length: 10 }, (_, i) => <i key={i} className={9 - i < segs ? 'on' : ''} />)}</span>
        <span className="fg-tl">Protein</span><b>{prot}<small>/{pT} g</small></b>
      </span>
    </button>
    <div className="inst-foot">
      <span className="inst-note">{!kcal ? 'Nothing logged yet' : over ? `${(kcal - tgt).toLocaleString()} kcal over target` : `${(tgt - kcal).toLocaleString()} kcal to F`}</span>
      <button type="button" className="pxbtn refuel" data-sel onClick={() => { sfx('pump'); buzz(12); open({ kind: 'refuel' }); }}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M3 21h13M7 7h5v4H7z M15 9l3 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" /></svg>
        Refuel</button>
    </div>
  </section>;
}
function RefuelSheet({ s, onPick, onHealth }) {
  if (!s.favorites.length) return <div className="rf-empty"><p>No favourites yet. Star a meal in Health and it shows up here.</p><button type="button" className="pxbtn" data-sel onClick={onHealth}>Open Health</button></div>;
  return <div className="rf"><p className="inst-note">Tap a favourite to log one serving now.</p>
    <ul className="rf-list">{s.favorites.map(f => <li key={f.name}><button type="button" className="rf-item" data-sel onClick={() => onPick(f)}>
      <b>{f.name}</b><span>{f.calories} kcal · {f.protein} g protein</span><Icon n="plus" s={18} /></button></li>)}</ul>
    <button type="button" className="pxbtn" data-sel onClick={onHealth}>All meals in Health</button></div>;
}

// Weather: a small PS2 skybox. Display only: nothing here looks or acts clickable.
function Skybox({ w: w0 }) {
  const w = w0 || { temp: '–', label: 'Weather loading', feels: '–', uv: 0, wind: null }; // the app's Open-Meteo data (no high/low or wind)
  const [open, setOpen] = useState(false);
  const cond = /rain|shower|drizzle/i.test(w.label) ? 'rain' : /clear|sun/i.test(w.label) ? 'sun' : /snow/i.test(w.label) ? 'snow' : 'cloud';
  const cloud = (x, y, k) => <polygon key={x + '' + y} points={`${x},${y} ${x + 8 * k},${y - 7 * k} ${x + 19 * k},${y - 9 * k} ${x + 27 * k},${y - 4 * k} ${x + 34 * k},${y - 6 * k} ${x + 40 * k},${y} `} />;
  const layer = (cl, ks) => <g className={cl}>{[0, 160].map(o => <g key={o} transform={`translate(${o} 0)`}>{ks.map(([x, y, k]) => cloud(x, y, k))}</g>)}</g>;
  const sway = Math.min(14, 3 + (w.wind || 6) * .55), gid = useRef('sky-g' + Math.random().toString(36).slice(2, 7)).current;
  // The scene: one drawing, shown small in the phone strip and full size in the panel.
  const scene = (id, sock) => <svg viewBox="0 0 160 96" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="s0" /><stop offset="1" className="s1" /></linearGradient></defs>
    <rect width="160" height="96" fill={`url(#${id})`} />
    {cond === 'sun' && <g className="sk-sun"><polygon points="40,14 47,17 50,24 47,31 40,34 33,31 30,24 33,17" /></g>}
    {layer('sky-c2', [[10, 30, .8], [92, 22, .7]])}
    {layer('sky-c1', [[40, 44, 1.1], [118, 38, 1]])}
    {cond === 'rain' && <g className="sk-rain">{Array.from({ length: 14 }, (_, i) => <line key={i} x1={6 + i * 11} y1={44 + (i % 3) * 7} x2={2 + i * 11} y2={54 + (i % 3) * 7} />)}</g>}
    <polygon className="sky-hill" points="0,96 0,74 22,68 48,76 74,64 102,72 128,62 160,70 160,96" />
    {sock && <><g className="sky-pole"><rect x="139" y="34" width="2" height="34" /></g>
      <g className="sky-sock" style={{ '--sw': sway + 'deg' }}><polygon points="141,35 156,37 156,41 141,43" /><polygon className="st" points="146,35.7 151,36.4 151,41.6 146,42.3" /></g></>}
  </svg>;
  const uv = <span className="uv" role="img" aria-label={`UV index ${w.uv} of 11`}>{Array.from({ length: 11 }, (_, i) => <i key={i} className={i < w.uv ? 'on u' + Math.min(4, Math.floor(i / 2.4)) : ''} />)}</span>;
  // Phone: a slim HUD strip under the next prayer (tap → the full sky grows open under it).
  // Wider screens show the full panel and the strip is not rendered as a control (CSS).
  return <section className={'inst sky slate sky-' + cond + (open ? ' open' : '')} aria-label="Weather">
    <div className="inst-h"><span className="tabl"><span>Weather</span></span></div>
    <button type="button" className="sky-strip" data-sel aria-expanded={open} aria-controls="sky-full"
      aria-label={`Weather ${w.temp}°, ${w.label}, feels like ${w.feels}°, UV ${w.uv}. ${open ? 'Hide' : 'Show'} the sky`}
      onClick={() => { setOpen(o => !o); sfx(open ? 'back' : 'confirm'); buzz(5); }}>
      <span className="sky-mini" aria-hidden="true">{scene(gid + 'm', false)}</span>
      <span className="sky-sum" aria-hidden="true"><b className="sky-t">{w.temp}°</b><span><b>{w.label}</b><em>Feels {w.feels}°</em></span></span>
      <span className="sky-side" aria-hidden="true">
        <span className="sky-wind"><svg className="sky-msock" viewBox="0 0 24 24" style={{ '--sw': sway + 'deg' }}><rect x="3" y="3" width="2" height="19" className="pole" /><g className="sock"><polygon points="5,4 21,6.5 21,11.5 5,13" /><polygon className="st" points="10.5,4.8 15.5,5.6 15.5,11.9 10.5,12.5" /></g></svg>{w.wind == null ? '' : w.wind + ' km/h'}</span>
        <span className="sky-uvl">UV {w.uv}{uv}</span>
      </span>
      <svg className="sky-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6" /></svg>
    </button>
    <div className="sky-full" id="sky-full"><div className="sky-full-in">
      <div className="sky-win" aria-hidden="true">{scene(gid, true)}<b className="sky-temp">{w.temp}°</b></div>
      <p className="sky-l"><b>{w.label}</b> · feels {w.feels}°</p>
      <div className="sky-meta">
        <span className="uv-w"><span>UV {w.uv}</span>{uv}</span>
        {w.uvMax != null && <span>UV max {w.uvMax}</span>}
      </div>
    </div></div>
  </section>;
}

// Tip: a loading-screen hint. The text types on; "Next hint" cycles.
function Hint() {
  const [i, setI] = useState(() => new Date().getDate() % D.tips.length), tip = D.tips[i];
  const text = useType(tip, 52, true);
  return <section className="inst hint slate" aria-label="Hint">
    <div className="inst-h"><span className="tip-disc" aria-hidden="true" /><span className="tabl"><span>Hint</span></span></div>
    <p><span className="sr">{tip}</span><span aria-hidden="true">{text}{text.length < tip.length && <i className="cur" />}</span></p>
    <button type="button" className="pxbtn hint-next" data-sel onClick={() => { setI((i + 1) % D.tips.length); sfx('hint'); }}>Next hint</button>
  </section>;
}

// Day rank: today's quests only, cosmetic (no XP). Shown with the raw tally, never a "failed" mark.
// Quests are cleared on Habits, so Home stamps a new rank in when you come back to it.
const RANKS = ['–', 'C', 'B', 'A', 'S'];
const rankOf = (done, n) => !n || !done ? 0 : done >= n ? 4 : done / n >= .75 ? 3 : done / n >= .5 ? 2 : 1;
let rankSeen = null; // the rank Home last showed this session
function RankPlate({ done, n }) {
  const r = rankOf(done, n), [shown, setShown] = useState(() => rankSeen == null ? r : rankSeen), [fx, setFx] = useState(null);
  useEffect(() => {
    const prev = rankSeen; rankSeen = r;
    if (prev == null || prev === r) { setShown(r); return; }
    const t = setTimeout(() => { setShown(r); setFx({ up: r > prev, id: Date.now() }); if (r > prev) { sfx('rank', r / 4); buzz([8, 40, 14]); } }, RT.reduced() ? 0 : 650);
    return () => { clearTimeout(t); setShown(r); };
  }, [r]);
  return <div className={'rank slate r' + shown + (fx ? (fx.up ? ' up' : ' down') : '')} role="img"
    aria-label={r ? `Day rank ${RANKS[r]}: ${done} of ${n} quests cleared` : `Day rank: none yet, ${done} of ${n} quests cleared`}>
    <span className="rank-l" aria-hidden="true">Rank</span>
    <b className="rank-g" key={fx ? fx.id : 0} aria-hidden="true">{RANKS[shown]}</b>
    <em className="rank-t" aria-hidden="true">{done}/{n} quests</em>
  </div>;
}

function Home({ s, act, go, land, prefs, open }) {
  const T = D.today, now = useNow(30000);
  const list = habitsForDay(s, T), hc = s.habitChecked[T] || {}, hDone = list.filter(h => hc[h.id]).length;
  const water = D.waterCount(s.water, T), wT = D.waterTarget, en = s.energy[T] || 0, pc = s.prayerChecked[T] || {};
  const di = dayInfo(s, T), att = !!s.attend[T];
  const streak = Math.max(0, ...s.habits.map(h => streakOf(h.id, s.habitChecked)));
  const atk = di.type === 'rest' ? ['Rest day', .5] : att ? ['Workout · checked in', 1] : ['Workout · not yet', .2];
  // Ali's order: the whole card on top, then the next prayer, energy + hydration, the mission,
  // weather above fuel. Quests and the stack live on their own pages.
  return <div className="home">
    <section className="player slate" aria-label="Player card">
      <div className="pc-head"><span className="tabl"><span>Player card</span></span><span className="pc-day">{fmtDay(T, { weekday: 'long' })}</span><span className="pc-status">Model view <i>//</i> Active</span></div>
      <div className="pc-body">
        <div className="pc-view"><PlayerViewer energy={en} /><CardBar onMoves={() => open({ kind: 'moves' })} /></div>
        <div className="pc-id">
          <div className="pc-name">Name: <b>{D.profile.name}</b></div>
          <div className="pc-row2"><div className="pc-sub">Day {D.profile.day} · {di.type === 'rest' ? 'Rest day' : di.split}</div><RankPlate done={hDone} n={list.length} /></div>
          <ul className="pc-stats">{[ // each stat is a shortcut to the thing it reads
            ['HP', en / 5, en * 20, `Energy · ${en ? D.ENERGY[en - 1] : 'set it on the gauge'}`, 'Open the energy gauge', () => land('home', '.cluster .gauge:first-child')],
            ['ATK', atk[1], Math.round(atk[1] * 100), atk[0], 'Open Health', () => land('health', '.hpage .mission')],
            ['DEF', hDone / Math.max(1, list.length), Math.round(hDone / Math.max(1, list.length) * 100), `Habits · ${hDone} of ${list.length}`, 'Open today’s quests', () => land('habits', '.qpage .qboard')],
            ['SPD', water / wT, Math.round(water / wT * 100), `Water · ${water} of ${wT}`, 'Open the bottles', () => land('home', '.cluster .gauge:nth-child(2)')],
            ['STYLE', streak / 30, Math.min(99, streak * 3 + 40), `Streak · ${streak} days`, 'Open the stat grid', () => land('habits', '.sgrid'), 'lav'],
          ].map(([k, v, n, sub, what, f, tone]) => <li key={k}><button type="button" className="stat-btn" data-sel data-stat={k} aria-label={`${k} ${n}, ${sub.replace(' · ', ': ')}. ${what}`}
            onClick={() => { sfx('confirm'); buzz(6); f(); }}><span>{k}</span><Bar v={v} tone={tone} /><b>{n}</b><em>{sub}</em><Icon n="right" s={14} /></button></li>)}</ul>
        </div>
      </div>
    </section>
    <div className="menu">
      <PrayerArc pc={pc} act={act} now={now} />
      <Skybox w={D.weather} />
      <Cluster en={en} water={water} wT={wT} act={act} tilt={!!(prefs && prefs.tilt)} />
      <Mission act={act} go={go} di={di} att={att} />
      <FuelGauge s={s} go={go} open={open} />
      <Hint />
    </div>
  </div>;
}

// ── HEALTH: training ──
// ── HEALTH (round 7, step 4): the training bench ──
// Real objects, one per job: the week as memory cards (reading fuel and check-ins), the mission
// (muscle map, barbell hold-to-check-in, split cartridges), the fuel gauge and three macro
// canisters, the day's meals as a thermal receipt, favourites as a vending machine (the hero: an
// item drops and flies onto the receipt), the weight as a bathroom scale over a strip chart, and
// the gym as a 12-week punch card. Data and features are the app's (FitnessPage): split per day,
// attendance, gym/rest targets, meals with servings, favourites, weight log.
// The app's gymStreak: count back over gym days; today doesn't break it until it's over.
function gymStreak(s) { let n = 0; for (let i = 0; i <= 365; i++) { const k = addDays(D.today, -i); if (dayInfo(s, k).type === 'rest') continue; if (s.attend[k]) n++; else if (i > 0) break; } return n; }

function Canister({ label, v, goal, tone }) {
  const f = v / Math.max(1, goal), over = f > 1.02;
  return <div className={'cn ' + tone + (over ? ' over' : '')} role="meter" aria-valuemin={0} aria-valuemax={Math.max(goal, v)} aria-valuenow={v} aria-label={`${label}: ${v} of ${goal} grams`}>
    <span className="cn-glass" aria-hidden="true">
      <span className="cn-liq" style={{ '--l': Math.min(1.22, f) / 1.22 }}><i className="cn-wave" /></span>
      <span className="cn-goal" style={{ '--g': 1 / 1.22 }} /><span className="cn-overzone" style={{ '--g': 1 / 1.22 }} />
      <span className="cn-shine" />
    </span>
    <span className="cn-l" aria-hidden="true">{label}</span>
    <span className="cn-v" aria-hidden="true"><b><span key={v} className="roll">{v}</span></b><small>/{goal} g</small></span>
  </div>;
}

function FuelPanel({ s, day, open }) {
  const tg = targetsFor(s, day), rest = dayInfo(s, day).type === 'rest', kcal = dayTot(s, day, 'calories'), over = kcal > tg.cal;
  return <section className="inst hfuel slate" aria-label="Fuel">
    <div className="inst-h"><span className="tabl"><span>Fuel</span><b>{kcal.toLocaleString()}/{tg.cal.toLocaleString()}</b></span><span className="tag">{rest ? 'Rest · low carb' : 'Gym day'}</span></div>
    <div className="hf-body">
      <div className="hf-dial" role="img" aria-label={`Calories: ${kcal} of ${tg.cal}`}><FuelDial kcal={kcal} tgt={tg.cal} /></div>
      <div className="hf-cans">
        <Canister label="Protein" v={dayTot(s, day, 'protein')} goal={tg.prot} tone="p" />
        <Canister label="Carbs" v={dayTot(s, day, 'carbs')} goal={tg.carb} tone="c" />
        <Canister label="Fat" v={dayTot(s, day, 'fat')} goal={tg.fat} tone="f" />
      </div>
    </div>
    <p className="inst-note">{!kcal ? 'Nothing logged yet.' : over ? `${(kcal - tg.cal).toLocaleString()} kcal over target.` : `${(tg.cal - kcal).toLocaleString()} kcal left to target.`}</p>
    <span className="glow cta-w"><button type="button" className="cta slate" data-sel onClick={() => open({ kind: 'coach', day })}><Icon n="bolt" />Log food with AI<span className="dim">Coach</span></button></span>
  </section>;
}

// Meals as a thermal receipt: one printed line per meal, total at the foot, a torn edge. A new
// meal (coach, vending, favourite) feeds in and its line types out with the printer's whine.
function Receipt({ s, day, act, paperRef }) {
  const meals = s.meals[day] || [], [sel, setSel] = useState(null), [fresh, setFresh] = useState(null), known = useRef(null);
  const tot = f => Math.round(sum(meals, m => mealMacro(m, f)));
  useEffect(() => {
    const ids = meals.map(m => m.id), k = known.current; known.current = { day, ids };
    if (!k || k.day !== day) { setSel(null); return; }
    const id = ids.find(x => !k.ids.includes(x)); if (!id) return;
    setFresh(id); sfx('print'); buzz([4, 20, 4, 20, 4]); const t = setTimeout(() => setFresh(x => x === id ? null : x), 900); return () => clearTimeout(t);
  }, [meals.map(m => m.id).join(), day]);
  const isFav = m => s.favorites.some(f => f.name === m.name);
  return <section className="inst rcpt slate" aria-label="Meals">
    <div className="inst-h"><span className="tabl"><span>Meals</span><b>{meals.length}</b></span></div>
    <div className="rc-slot" aria-hidden="true" />
    <div className="rc-paper" ref={paperRef}>
      <div className="rc-head" aria-hidden="true"><b>Fuel log</b><span>{fmtDay(day, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
      {meals.length === 0 ? <p className="rc-empty">No receipt yet. Ask the coach or hit the vending machine.</p> :
        <ul className="rc-list">{meals.map(m => { const on = sel === m.id, k = Math.round(mealMacro(m, 'calories'));
          return <li key={m.id} data-id={m.id} className={'rc-line' + (on ? ' open' : '') + (fresh === m.id ? ' fresh' : '')}>
            <button type="button" className="rc-row" data-sel aria-expanded={on} onClick={() => { setSel(on ? null : m.id); sfx('tick'); }}
              aria-label={`${m.name}${(m.servings || 1) !== 1 ? `, ${m.servings} servings` : ''}, ${k} calories${m.time ? `, ${to12(m.time)}` : ''}. ${on ? 'Hide' : 'Show'} options`}>
              <span className="rc-t">{m.time ? to12(m.time).replace(' ', '') : ''}</span>
              <span className="rc-n">{m.name}{(m.servings || 1) !== 1 && <em> ×{m.servings}</em>}</span>
              <span className="rc-k">{k}</span>
              <span className="rc-m">P {Math.round(mealMacro(m, 'protein'))} · C {Math.round(mealMacro(m, 'carbs'))} · F {Math.round(mealMacro(m, 'fat'))}</span>
            </button>
            {on && <div className="rc-opts">
              <div className="stepper" role="group" aria-label={`Servings of ${m.name}`}>
                <button type="button" data-sel aria-label="Fewer servings" onClick={() => act.serving(day, m.id, -.5)}><Icon n="minus" s={16} /></button><span>×{m.servings || 1}</span>
                <button type="button" data-sel aria-label="More servings" onClick={() => act.serving(day, m.id, .5)}><Icon n="plus" s={16} /></button>
              </div>
              <button type="button" className={'ib' + (isFav(m) ? ' on' : '')} data-sel aria-pressed={isFav(m)} aria-label={`Favorite ${m.name}`} onClick={() => act.toggleFav(m)}><Icon n="star" s={18} /></button>
              <button type="button" className="ib" data-sel aria-label={`Delete ${m.name}`} onClick={() => { setSel(null); act.deleteMeal(day, m.id); }}><Icon n="trash" s={18} /></button>
            </div>}
          </li>; })}</ul>}
      <div className="rc-tot"><span>Total</span><b>{tot('calories').toLocaleString()} kcal</b></div>
      <div className="rc-mac">P {tot('protein')} g · C {tot('carbs')} g · F {tot('fat')} g</div>
      <i className="rc-tear" aria-hidden="true" />
    </div>
  </section>;
}

// Favourites as a vending machine. Tap a slot: the coil turns, the item drops into the bin and
// flies onto the receipt (a shared-element move), then the receipt prints its line. Restock: an
// eject button per slot removes a favourite; ★ on a receipt line stocks a new slot.
function Vending({ s, day, act, paperRef }) {
  const favs = s.favorites, n = Math.max(6, Math.ceil(favs.length / 3) * 3), [busy, setBusy] = useState(null), [stock, setStock] = useState(false), [fresh, setFresh] = useState(null);
  const packs = useRef({}), known = useRef(null), dayName = day === D.today ? 'today' : fmtDay(day);
  useEffect(() => { const names = favs.map(f => f.name), k = known.current; known.current = names; if (!k) return; const nw = names.find(x => !k.includes(x)); if (nw) { setFresh(nw); sfx('clack'); setTimeout(() => setFresh(x => x === nw ? null : x), 900); } }, [favs.map(f => f.name).join()]);
  const vend = (f, i) => {
    if (busy !== null || stock) return; setBusy(i); sfx('vend'); buzz([8, 60, 8, 60, 8, 300, 30]);
    const add = () => { act.addMeal(day, { ...f, id: uid('m'), servings: 1 }, true); setBusy(null); };
    if (RT.reduced()) { add(); return; }
    setTimeout(() => { // the item has dropped: it flies from the bin to the receipt's foot
      const a = packs.current[i], b = paperRef.current; if (!a || !b || !document.body.animate) { add(); return; }
      const r = a.getBoundingClientRect(), q = b.querySelector('.rc-tot') || b, t = q.getBoundingClientRect(), g = a.cloneNode(true);
      g.className += ' vd-fly'; Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 60, pointerEvents: 'none' });
      document.body.appendChild(g);
      const dx = t.left + t.width / 2 - (r.left + r.width / 2), dy = t.top - (r.top + r.height / 2);
      const an = g.animate([{ transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 }, { transform: `translate(${dx * .45}px, ${Math.min(dy, 0) - 60}px) rotate(-12deg) scale(.8)`, opacity: 1, offset: .45 },
        { transform: `translate(${dx}px, ${dy}px) rotate(8deg) scale(.32)`, opacity: .2 }], { duration: 520, easing: 'cubic-bezier(.3,.7,.4,1)' });
      an.onfinish = () => { g.remove(); add(); };
    }, 640);
  };
  const code = i => 'AB'[Math.floor(i / 3) % 2] + (i % 3 + 1) + (i >= 6 ? "'" : '');
  return <section className={'inst vend slate' + (stock ? ' stock' : '')} aria-label="Favorites">
    <div className="inst-h"><span className="tabl"><span>Favorites</span><b>{favs.length}</b></span>
      {favs.length > 0 && <button type="button" className={'pxbtn' + (stock ? ' hot' : '')} data-sel aria-pressed={stock} onClick={() => { setStock(x => !x); sfx(stock ? 'back' : 'confirm'); }}>{stock ? 'Done' : 'Restock'}</button>}</div>
    <div className="vd-box">
      <div className="vd-glass">
        <ul className="vd-grid">{Array.from({ length: n }, (_, i) => { const f = favs[i];
          return <li key={f ? f.name : 'e' + i} className={'vd-slot' + (f ? '' : ' empty') + (busy === i ? ' vending' : '') + (f && fresh === f.name ? ' fresh' : '')}>
            {f ? <button type="button" className="vd-btn" data-sel disabled={stock || (busy !== null && busy !== i)} onClick={() => vend(f, i)} aria-label={`${code(i)}: ${f.name}, ${f.calories} kcal. Add to ${dayName}`}>
              <span className="vd-coil" aria-hidden="true" />
              <span className={'vd-pack c' + (i % 5)} ref={el => { packs.current[i] = el; }} aria-hidden="true"><b>{f.name}</b></span>
              <span className="vd-tag" aria-hidden="true"><em>{code(i)}</em><b>{f.calories}</b><small>kcal</small></span>
            </button> : <span className="vd-btn" aria-hidden="true"><span className="vd-coil" /><span className="vd-tag"><em>{code(i)}</em><small>Empty</small></span></span>}
            {stock && f && <button type="button" className="ib vd-eject" data-sel aria-label={`Remove ${f.name} from favorites`} onClick={() => { sfx('back'); act.toggleFav(f); }}><Icon n="x" s={16} /></button>}
          </li>; })}</ul>
      </div>
      <div className="vd-bin" aria-hidden="true"><span>Push</span></div>
    </div>
    <p className="inst-note">{stock ? 'Eject a slot to remove it.' : favs.length ? `Tap a slot to add it to ${dayName}.` : 'Empty machine. Star a meal on the receipt to stock it.'}</p>
  </section>;
}

// Weight: a bathroom scale (a numbered dial turns under a fixed needle) over a strip chart (the
// pen has traced the last six weeks; the newest point sits at the pen).
const SC = { cx: 120, cy: 330, r: 292, deg: 1.6 };
function WeightBench({ s, open }) {
  const bw = s.bwLog, last = bw[bw.length - 1], first = bw[0], w = last ? last.weight : 0, delta = last && first ? Math.round((last.weight - first.weight) * 10) / 10 : 0;
  const dial = useRef(), prev = useRef(w);
  useSpring(w, x => { if (dial.current) dial.current.setAttribute('transform', `rotate(${(-(x - 150) * SC.deg).toFixed(3)} ${SC.cx} ${SC.cy})`); }, 90, 9);
  useEffect(() => { if (prev.current !== w) { sfx('scale'); buzz([20, 40, 12]); } prev.current = w; }, [w]);
  const ticks = []; for (let lb = 80; lb <= 260; lb += .5) { const a = (lb - 150) * SC.deg, maj = lb % 5 === 0, r0 = SC.r - (maj ? 24 : lb % 1 === 0 ? 15 : 10), p = (rr) => [SC.cx + rr * Math.sin(a * Math.PI / 180), SC.cy - rr * Math.cos(a * Math.PI / 180)];
    const [x0, y0] = p(r0), [x1, y1] = p(SC.r - 2); ticks.push(<line key={lb} x1={x0.toFixed(1)} y1={y0.toFixed(1)} x2={x1.toFixed(1)} y2={y1.toFixed(1)} className={maj ? 'tk maj' : 'tk'} />);
    if (lb % 10 === 0) { const [tx, ty] = p(SC.r - 40); ticks.push(<text key={'t' + lb} x={tx.toFixed(1)} y={ty.toFixed(1)} textAnchor="middle" transform={`rotate(${a.toFixed(2)} ${tx.toFixed(1)} ${ty.toFixed(1)})`} className="sc-n">{lb}</text>); } }
  // strip chart
  const W = 260, H = 96, ws = bw.map(x => x.weight), lo = Math.min(...ws) - .8, hi = Math.max(...ws) + .8, t0 = dateOf(first ? first.date : D.today), t1 = dateOf(D.today), span = Math.max(1, t1 - t0);
  const pt = x => [12 + (dateOf(x.date) - t0) / span * (W - 40), 8 + (hi - x.weight) / Math.max(.1, hi - lo) * (H - 16)];
  const path = bw.map((x, i) => { const [a, b] = pt(x); return (i ? 'L' : 'M') + a.toFixed(1) + ' ' + b.toFixed(1); }).join(' '), pen = last ? pt(last) : [W - 28, H / 2];
  return <section className="inst wbench slate" aria-label="Weight">
    <div className="inst-h"><span className="tabl"><span>Weight</span><b>{w ? w.toFixed(1) : '—'} lb</b></span>
      <button type="button" className="pxbtn" data-sel onClick={() => { sfx('confirm'); open({ kind: 'weight' }); }}>Step on</button></div>
    <div className="sc-body" aria-hidden="true">
      <svg className="sc-dial" viewBox="0 0 240 112">
        <defs><linearGradient id="sc-face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f6f1e8" /><stop offset="1" stopColor="#d9d0c2" /></linearGradient>
          <clipPath id="sc-win"><rect x="10" y="8" width="220" height="96" rx="10" /></clipPath></defs>
        <rect x="4" y="2" width="232" height="108" rx="14" fill="url(#tc-chrome)" />
        <g clipPath="url(#sc-win)"><rect x="10" y="8" width="220" height="96" fill="url(#sc-face)" /><g ref={dial}>{ticks}</g>
          <rect x="10" y="8" width="220" height="96" className="sc-glass" /></g>
        <path d="M120 10 L123 44 L120 50 L117 44 Z" className="sc-ndl" />
      </svg>
      <span className="sc-lcd">{w ? w.toFixed(1) : '---.-'}<small>LB</small></span>
    </div>
    <div className="sc-strip" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`}>
        <path d={path} className="sc-trace" pathLength="100" key={bw.length} />
        <g transform={`translate(${pen[0].toFixed(1)} ${pen[1].toFixed(1)})`} className="sc-pen"><circle r="3" /><path d="M0 0 L22 -10 L26 -6 Z" /></g>
      </svg>
      <span className={'sc-delta' + (delta > 0 ? ' up' : '')}>{delta > 0 ? '+' : delta < 0 ? '−' : '±'}{Math.abs(delta).toFixed(1)} lb · {Math.max(1, Math.round(span / 6048e5))} wk</span>
    </div>
    <p className="sr-only">{w ? `Last weigh-in ${w.toFixed(1)} pounds. Change over ${Math.max(1, Math.round(span / 6048e5))} weeks: ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta).toFixed(1)} pounds.` : 'No weigh-ins yet.'}</p>
  </section>;
}

// The gym as a 12-week membership punch card: a hole for each check-in, a printed ring for a
// missed gym day, a dot for a rest day. A new check-in punches its hole (the chad falls).
function PunchCard({ s }) {
  const T = D.today, start = mondayOf(addDays(T, -77)), weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  const n = Object.keys(s.attend).filter(k => k >= start && k <= T).length, st = gymStreak(s), seen = useRef(null), [punch, setPunch] = useState(null);
  useEffect(() => { const ks = Object.keys(s.attend), k = seen.current; seen.current = ks; if (!k) return; const nw = ks.find(x => !k.includes(x) && x >= start); if (nw) { setPunch(nw); sfx('hole', 0, RT.reduced() ? 0 : .25); setTimeout(() => setPunch(x => x === nw ? null : x), 1200); } }, [Object.keys(s.attend).join()]);
  return <section className="inst punch slate" aria-label="Gym punch card">
    <div className="inst-h"><span className="tabl"><span>Gym card</span><b>{n}</b></span></div>
    <div className="pc-card" role="img" aria-label={`12-week gym card: ${n} check-ins, streak ${st} gym ${st === 1 ? 'day' : 'days'}`}>
      <div className="pc-top" aria-hidden="true"><b>Iron club</b><span>Member {D.profile.id}</span><em className="pc-stamp">Streak {st}</em></div>
      <div className="pc-grid" aria-hidden="true">
        <span className="pc-c" />{weeks.map((_, i) => <span key={i} className="pc-wk">{i + 1}</span>)}
        {[0, 1, 2, 3, 4, 5, 6].map(d => <React.Fragment key={d}><span className="pc-dl">{'MTWTFSS'[d]}</span>
          {weeks.map(w => { const k = w[d], cls = s.attend[k] ? 'hit' : k > T ? 'fut' : dayInfo(s, k).type === 'rest' ? 'rest' : 'miss';
            return <span key={k} className={'pc-h ' + cls + (k === T ? ' now' : '') + (punch === k ? ' punched' : '')}>{punch === k && <i className="pc-chad" />}</span>; })}
        </React.Fragment>)}
      </div>
    </div>
  </section>;
}

function Health({ s, act, open }) {
  const [day, setDay] = useState(D.today), paper = useRef(null);
  const read = k => { const di = dayInfo(s, k), tg = targetsFor(s, k), kc = dayTot(s, k, 'calories'), att = !!s.attend[k];
    return { v: kc / tg.cal, gold: di.type === 'rest' ? kc >= tg.cal * .9 : att, tag: di.type === 'rest' ? 'Rest' : 'Gym', dot: att, aria: `${di.type === 'rest' ? 'rest day' : 'gym day'}, ${kc} of ${tg.cal} kcal${att ? ', checked in' : ''}` }; };
  return <div className="hpage">
    <StageSelect s={s} day={day} setDay={setDay} read={read} title="Training week" cls="hweek" />
    <div className="h-col h-l">
      <Mission act={act} day={day} di={dayInfo(s, day)} att={!!s.attend[day]} bench />
      <PunchCard s={s} />
      <WeightBench s={s} open={open} />
    </div>
    <div className="h-col h-r">
      <FuelPanel s={s} day={day} open={open} />
      <Receipt s={s} day={day} act={act} paperRef={paper} />
      <Vending s={s} day={day} act={act} paperRef={paper} />
    </div>
  </div>;
}

// ── HABITS: quests ──
const EMOJI = ['🚶', '📖', '🤸', '✍️', '🚿', '🌙', '💧', '🧘', '🏃', '🥗', '🦷', '📵', '☀️', '🎧', '🧹', '📞'];
// LCD clock faces (Ali: "LCD clock + phone wheel"). The digits are drawn seven-segment (lit ones glow,
// unlit ones ghost like a real LCD's 88:88). A real <input type="time"> lies invisibly over the face:
// on an iPhone a tap opens its own time wheel; on desktop you type or use the arrow keys.
const SEGS = { a: [3, 1, 6, 1.8], b: [9.2, 2.6, 1.8, 6.4], c: [9.2, 11, 1.8, 6.4], d: [3, 17.2, 6, 1.8], e: [1, 11, 1.8, 6.4], f: [1, 2.6, 1.8, 6.4], g: [3, 9.1, 6, 1.8] };
const DIGIT = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
function Seg7({ d }) {
  const on = DIGIT[d] || '';
  return <svg className="seg7" viewBox="0 0 12 20" aria-hidden="true">{Object.entries(SEGS).map(([k, [x, y, w, h]]) => <rect key={k} x={x} y={y} width={w} height={h} rx=".8" className={on.includes(k) ? 'on' : undefined} />)}</svg>;
}
const hmOf = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// The LCD is a button now (round 8): a tap opens the thumbwheels under the pair. (It used to be
// an invisible <input type="time"> over the digits; desktop Chrome only opens that picker from
// its hidden clock icon, so a click did nothing on Ali's Mac.)
const LcdTime = React.forwardRef(function LcdTime({ label, value, open, onOpen, ctl }, ref) {
  const hh = value ? +value.slice(0, 2) : 0, h12 = hh % 12 || 12;
  const digs = value ? [h12 >= 10 ? 1 : ' ', h12 % 10, value[3], value[4]] : ['-', '-', '-', '-'];
  return <button type="button" ref={ref} className={'lcd' + (value ? ' set' : '') + (open ? ' open' : '')} data-v={value} aria-expanded={!!open} aria-controls={ctl} onClick={onOpen}
    aria-label={`${label} time, ${value ? timeLabel(value) : 'not set'}. ${open ? 'Close the wheels' : value ? 'Change' : 'Set'}`}>
    <span className="lcd-l" aria-hidden="true">{label}</span>
    <span className="lcd-face" aria-hidden="true">
      <span className="lcd-digits"><Seg7 d={digs[0]} /><Seg7 d={digs[1]} /><i className="lcd-colon"><b /><b /></i><Seg7 d={digs[2]} /><Seg7 d={digs[3]} /></span>
      <span className="lcd-ap"><em className={value && hh < 12 ? 'on' : undefined}>AM</em><em className={value && hh >= 12 ? 'on' : undefined}>PM</em></span>
    </span>
  </button>;
});
// One thumbwheel: the rows sit on a 3D cylinder (20° a row). Drag 1:1; let go and it glides on
// with the flick's speed, then settles on a row; a wheel notch or an arrow key is one row; digits
// type the value. Every row that passes the window clicks (the `detent` sound). The value is an
// index into `items`; `wrap` drums go round (hours, minutes), the AM/PM drum stops at its ends.
const DRUM = { row: 40, deg: 20 }; DRUM.r = DRUM.row / 2 / Math.tan(DRUM.deg / 2 * Math.PI / 180);
function Drum({ items, idx, wrap, name, text, onIdx, onDone }) {
  const n = items.length, el = useRef(), rows = useRef([]), knurl = useRef([]), cb = useRef(onIdx);
  const P = useRef({ pos: idx, raf: 0, goal: null, last: idx, tickAt: 0, acc: 0, typed: '', typedAt: 0 });
  cb.current = onIdx;
  const norm = p => wrap ? ((Math.round(p) % n) + n) % n : Math.max(0, Math.min(n - 1, Math.round(p)));
  const paint = () => {
    const pos = P.current.pos, c = norm(pos);
    rows.current.forEach((r, i) => { if (!r) return;
      let d = i - pos; if (wrap) { d = ((d % n) + n) % n; if (d > n / 2) d -= n; }
      const a = Math.abs(d), show = a < 3.2;
      r.style.visibility = show ? 'visible' : 'hidden';
      if (show) { r.style.transform = `rotateX(${(-d * DRUM.deg).toFixed(2)}deg) translateZ(${DRUM.r.toFixed(1)}px)`; r.style.opacity = (1 - a / 3.4).toFixed(3); }
      if (i === c) r.setAttribute('data-on', ''); else r.removeAttribute('data-on');
    });
    knurl.current.forEach(k => k && (k.style.backgroundPositionY = (-pos * DRUM.row * .5).toFixed(1) + 'px'));
  };
  const clickIfCrossed = (v = 0) => { // one notch sound per row through the window
    const S = P.current, c = norm(S.pos);
    if (c === S.last) return; S.last = c; if (S.silent) return;
    const now = performance.now(); if (now - S.tickAt > 26) { S.tickAt = now; sfx('detent', Math.min(1, Math.abs(v) / 25)); buzz(2); }
    cb.current(c); // the LCD follows the wheel live
  };
  const stop = () => { cancelAnimationFrame(P.current.raf); P.current.raf = 0; };
  const settle = () => { const S = P.current, c = norm(S.pos); if (wrap) S.pos = c; else S.pos = Math.max(0, Math.min(n - 1, S.pos)); S.goal = null; paint(); const q = S.silent; S.silent = false; if (c !== S.last) { S.last = c; if (!q) cb.current(c); } };
  const glide = (to, ms, silent) => { // ease-out to a row: a flick decelerates into the notch
    stop(); const S = P.current, from = S.pos; S.goal = to; S.silent = !!silent;
    if (!wrap) to = Math.max(0, Math.min(n - 1, to));
    if (RT.reduced() || ms <= 0 || from === to) { S.pos = to; clickIfCrossed(); settle(); return; }
    const t0 = performance.now();
    const step = now => { const u = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - u, 3), prev = S.pos;
      S.pos = from + (to - from) * e; paint(); clickIfCrossed((S.pos - prev) * 60);
      if (u < 1) S.raf = requestAnimationFrame(step); else { S.raf = 0; settle(); } };
    S.raf = requestAnimationFrame(step);
  };
  const by = (k, ms = 140) => { const S = P.current, base = S.goal != null ? S.goal : Math.round(S.pos); glide(base + k, ms); };
  useEffect(() => { paint(); }, []);
  useEffect(() => { // the value changed from outside (Now, +30 min): roll there, the short way round
    const S = P.current; if (idx === S.last || idx === norm(S.goal != null ? S.goal : S.pos)) return;
    let d = idx - norm(S.pos); if (wrap && Math.abs(d) > n / 2) d -= Math.sign(d) * n;
    glide(Math.round(S.pos) + d, 260, true);
  }, [idx]);
  useEffect(() => { // a wheel notch = one row; trackpads add up their pixels
    const node = el.current;
    const w = e => { e.preventDefault(); const S = P.current, dy = e.deltaMode ? e.deltaY * DRUM.row : e.deltaY;
      if (Math.abs(dy) >= 30) { S.acc = 0; by(Math.sign(dy)); return; } // a mouse notch (≈ 100 px, a third of that on a 3× screen)
      S.acc += dy; while (Math.abs(S.acc) >= DRUM.row) { const s = Math.sign(S.acc); S.acc -= s * DRUM.row; by(s); } };
    node.addEventListener('wheel', w, { passive: false }); return () => { node.removeEventListener('wheel', w); stop(); };
  }, []);
  const down = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stop(); const S = P.current; try { el.current.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ }
    S.drag = { y0: e.clientY, p0: S.pos, moved: false, pts: [[performance.now(), e.clientY]] }; el.current.focus({ preventScroll: true });
  };
  const move = e => {
    const S = P.current, D2 = S.drag; if (!D2) return;
    const dy = D2.y0 - e.clientY; if (Math.abs(dy) > 4) D2.moved = true;
    let p = D2.p0 + dy / DRUM.row; if (!wrap) { const c = Math.max(0, Math.min(n - 1, p)); p = c + (p - c) * .35; } // rubber band past AM/PM
    const prev = S.pos; S.pos = p; D2.pts.push([performance.now(), e.clientY]); if (D2.pts.length > 6) D2.pts.shift();
    paint(); clickIfCrossed((p - prev) * 60);
  };
  const up = e => {
    const S = P.current, D2 = S.drag; if (!D2) return; S.drag = null;
    if (!D2.moved) { // a tap on a row above or below the window rolls to it
      const r = el.current.getBoundingClientRect(), off = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / DRUM.r));
      const k = Math.round(Math.asin(off) * 180 / Math.PI / DRUM.deg); if (k) by(k, 200); return;
    }
    const now = performance.now(), a = D2.pts.find(([t]) => now - t < 100) || D2.pts[0], b = D2.pts[D2.pts.length - 1];
    const v = now - b[0] > 80 ? 0 : (a[1] - b[1]) / DRUM.row / Math.max(.016, (b[0] - a[0]) / 1000); // rows per second (held still before letting go = no glide)
    let to = Math.round(S.pos + v * .22); const cap = wrap ? 24 : n; to = Math.max(Math.round(S.pos) - cap, Math.min(Math.round(S.pos) + cap, to));
    glide(to, Math.min(900, 160 + 120 * Math.sqrt(Math.abs(to - S.pos))));
  };
  const key = e => {
    const S = P.current, k = e.key;
    if (k === 'ArrowUp') by(1); else if (k === 'ArrowDown') by(-1); else if (k === 'PageUp') by(5, 220); else if (k === 'PageDown') by(-5, 220);
    else if (k === 'Home') glide(Math.round(S.pos) - norm(S.pos), 220); else if (k === 'End') glide(Math.round(S.pos) + (n - 1 - norm(S.pos)), 220);
    else if (k === 'Escape' || k === 'Enter') { e.stopPropagation(); onDone && onDone(); }
    else if (/^[0-9]$/.test(k) || (!wrap && /^[ap]$/i.test(k))) { // type-ahead: "7"; "1","2" → 12; "3","0" → 30; a / p
      const now = performance.now(), find = q => items.findIndex(x => { const v = String(x).toLowerCase(); return v === q || v === q.padStart(2, '0') || (!/\d/.test(q) && v.startsWith(q)); });
      let t = (now - S.typedAt < 1000 ? S.typed : '') + k.toLowerCase(), j = find(t); if (j < 0) { t = k.toLowerCase(); j = find(t); }
      S.typed = t; S.typedAt = now;
      if (j >= 0) { let d = j - norm(S.pos); if (wrap && Math.abs(d) > n / 2) d -= Math.sign(d) * n; glide(Math.round(S.pos) + d, 200); }
    } else return;
    e.preventDefault();
  };
  return <div className={'drum' + (wrap ? '' : ' short')} ref={el} tabIndex={0} role="spinbutton" aria-label={name} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={idx} aria-valuetext={text(idx)}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
    <span className="drum-knurl l" ref={k => { knurl.current[0] = k; }} aria-hidden="true" /><span className="drum-knurl r" ref={k => { knurl.current[1] = k; }} aria-hidden="true" />
    <span className="drum-cyl" aria-hidden="true">{items.map((x, i) => <span key={i} className="drum-row" ref={r => { rows.current[i] = r; }}>{x}</span>)}</span>
    <span className="drum-win" aria-hidden="true" />
  </div>;
}
const HOURS12 = Array.from({ length: 12 }, (_, i) => i + 1), MINS60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
function TimeDrums({ label, value, onChange, onDone, id }) {
  const hh = value ? +value.slice(0, 2) : 7, mm = value ? +value.slice(3, 5) : 0, h12 = hh % 12 || 12, ap = hh >= 12 ? 1 : 0;
  const V = useRef(); V.current = { h12, mm, ap };
  const set = (H, M, A) => onChange(hmOf(((H % 12) + (A ? 12 : 0)) * 60 + M));
  return <div className="drums" role="group" aria-label={`${label} time`} id={id}>
    <span className="drum-h" aria-hidden="true">Hour</span><span className="drum-h" aria-hidden="true">Min</span><span className="drum-h" aria-hidden="true" />
    <Drum items={HOURS12} wrap idx={h12 - 1} name="Hour" text={i => `${i + 1} o'clock`} onIdx={i => set(i + 1, V.current.mm, V.current.ap)} onDone={onDone} />
    <Drum items={MINS60} wrap idx={mm} name="Minute" text={i => `${i} minutes`} onIdx={i => set(V.current.h12, i, V.current.ap)} onDone={onDone} />
    <Drum items={['AM', 'PM']} idx={ap} name="AM or PM" text={i => i ? 'PM' : 'AM'} onIdx={i => set(V.current.h12, V.current.mm, i)} onDone={onDone} />
  </div>;
}
function HabitEditor({ h, day, slot, onSave, onDelete }) {
  const [name, setName] = useState(h ? h.name : ''), [emoji, setEmoji] = useState(h ? h.emoji : '🚶'), [scope, setScope] = useState(h && h.dayOnly ? 'day' : 'all'), [imp, setImp] = useState(!!(h && h.important));
  const [start, setStart0] = useState(slot ? slot.start : ''), [end, setEnd0] = useState(slot ? slot.end : ''), [all, setAll] = useState(false), [err, setErr] = useState('');
  const setStart = v => { setStart0(v); setErr(''); }, setEnd = v => { setEnd0(v); setErr(''); };
  const dayName = day === D.today ? 'today' : fmtDay(day);
  const now5 = () => { const d = new Date(); return hmOf(Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5 % 1440); };
  const [tray, setTray] = useState(null), [shown, setShown] = useState(null), lcdR = { start: useRef(), end: useRef() };
  const openT = k => { // tap an LCD: its wheels slide out (an empty one starts at now, or start + 30 min)
    if (tray === k) { setTray(null); sfx('back'); return; }
    if (k === 'start' && !start) setStart(now5());
    if (k === 'end' && !end) setEnd(hmOf(Math.min(1439, timeMinutes(start || now5()) + 30)));
    setTray(k); setShown(k); sfx('confirm'); buzz(4);
  };
  const closeT = () => { const k = tray; setTray(null); sfx('back'); setTimeout(() => k && lcdR[k].current && lcdR[k].current.focus(), 0); };
  return <form className="form" onSubmit={e => {
    e.preventDefault(); if (!name.trim()) return sfx('error');
    if (!validTimeRange(start, end)) { setErr('End time must be after start time.'); sfx('error'); buzz([20, 40, 20]); return; }
    onSave({ ...(h || { id: uid('h'), color: 'var(--c-1)' }), name: name.trim(), emoji, important: imp }, scope, { start, end, allDays: all });
  }}>
    <Field label="Quest"><input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="e.g. Drink water" /></Field>
    <div className="field lcd-field"><span>Time</span>
      <div className="lcd-pair"><LcdTime ref={lcdR.start} label="Start" value={start} open={tray === 'start'} onOpen={() => openT('start')} ctl="drums-start" /><span className="lcd-to" aria-hidden="true">→</span><LcdTime ref={lcdR.end} label="End" value={end} open={tray === 'end'} onOpen={() => openT('end')} ctl="drums-end" /></div>
      <div className={'drum-tray' + (tray ? ' open' : '')} {...(tray ? {} : { inert: '', 'aria-hidden': 'true' })}><div className="drum-tray-in">
        {shown && <TimeDrums key={shown} id={'drums-' + shown} label={shown === 'start' ? 'Start' : 'End'} value={shown === 'start' ? start : end} onChange={shown === 'start' ? setStart : setEnd} onDone={closeT} />}
        <div className="drum-foot"><span className="inst-note">Drag, flick or scroll a wheel. Keys: ↑ ↓, or type the number.</span><button type="button" className="pxbtn slate drum-done" onClick={closeT}>Done</button></div>
      </div></div>
      <div className="chips" role="group" aria-label="Quick times">
        <button type="button" className={'chip' + (!start && !end ? ' on' : '')} aria-pressed={!start && !end} onClick={() => { setStart(''); setEnd(''); setTray(null); sfx('tick'); }}>Any time</button>
        <button type="button" className="chip" onClick={() => { setStart(now5()); sfx('tick'); }}>Now</button>
        <button type="button" className="chip" disabled={!start} onClick={() => { setEnd(hmOf(Math.min(1439, timeMinutes(start) + 30))); sfx('tick'); }}>+30 min</button>
      </div>
      {err && <p className="opt-note warn" role="alert">{err}</p>}
    </div>
    {h && !h.dayOnly && <div className="field row lcd-all"><span>Apply time to all days<em>{all ? 'Changes the time on every day.' : `Only changes ${dayName}.`}</em></span><OnOff on={all} set={setAll} label="Apply time to all days" /></div>}
    <div className="field"><span>Icon</span><div className="emoji" role="radiogroup" aria-label="Icon">{EMOJI.map(x => <button key={x} type="button" role="radio" aria-checked={emoji === x} className={emoji === x ? 'on' : ''} onClick={() => { setEmoji(x); sfx('tick'); }}>{x}</button>)}</div></div>
    {!h && <div className="field"><span>When</span><div className="chips">{[['all', 'Every day'], ['day', `Just ${dayName}`]].map(([k, l]) => <button key={k} type="button" className={'chip' + (scope === k ? ' on' : '')} aria-pressed={scope === k} onClick={() => { setScope(k); sfx('tick'); }}>{l}</button>)}</div></div>}
    <div className="field row"><span>Important (+30 XP)</span><OnOff on={imp} set={setImp} label="Important" /></div>
    <div className="row-btns">{h && (h.dayOnly ? <button type="button" className="pxbtn slate danger" onClick={() => onDelete(h, false)}>Delete</button>
      : <><button type="button" className="pxbtn slate danger" onClick={() => onDelete(h, false)}>Skip {dayName}</button><button type="button" className="pxbtn slate danger" onClick={() => onDelete(h, true)}>Delete from {dayName} on</button></>)}<span className="glow"><button type="submit" className="pxbtn slate hot">Save</button></span></div>
  </form>;
}
function UrgentEditor({ day, onSave }) {
  const [text, setText] = useState(''), [scope, setScope] = useState('day');
  return <form className="form" onSubmit={e => { e.preventDefault(); if (!text.trim()) return sfx('error'); onSave({ id: uid('u'), text: text.trim(), done: false, scope, startDate: day, endDate: scope === 'week' ? addDays(day, 6) : scope === 'day' ? day : '', completedDates: [] }); }}>
    <Field label="Urgent quest"><input value={text} onChange={e => setText(e.target.value)} maxLength={60} placeholder="e.g. Pay the phone bill" /></Field>
    <div className="field"><span>Shows</span><div className="chips">{[['day', 'One day'], ['week', 'This week'], ['everyday', 'Every day']].map(([k, l]) => <button key={k} type="button" className={'chip' + (scope === k ? ' on' : '')} aria-pressed={scope === k} onClick={() => { setScope(k); sfx('tick'); }}>{l}</button>)}</div></div>
    <div className="row-btns"><span className="glow"><button type="submit" className="pxbtn slate hot">Add</button></span></div>
  </form>;
}
// The Habits page (round 7): stage select (the week) → the urgent hook → the quest board of dog
// tags → the stat grid. Kive patterns: filter chips with live counts and a FLIP reflow, a
// shared-element zoom (grid node → its stats card), batch counters. The combo is cosmetic: the
// XP stays the app's (+20, or +30 for an important quest).
const MILES = [7, 14, 30, 60, 100], COMBO_MS = 6000;
function useCombo() {
  const R = useRef({ n: 0, at: 0, t: 0 }), [c, setC] = useState({ n: 0, at: 0, end: false });
  useEffect(() => () => clearTimeout(R.current.t), []);
  const hit = () => {
    const S = R.current, now = performance.now();
    S.n = S.n && now - S.at < COMBO_MS ? S.n + 1 : 1; S.at = now; clearTimeout(S.t);
    setC({ n: S.n, at: now, end: false });
    S.t = setTimeout(() => {
      const n = S.n; S.n = 0;
      if (n < 2) return setC({ n: 0, at: 0, end: false });
      setC(v => ({ ...v, end: true })); S.t = setTimeout(() => setC({ n: 0, at: 0, end: false }), 1500);
    }, COMBO_MS);
    return S.n;
  };
  return [c, hit];
}
// Cosmetic, so hidden from screen readers: the stamps and the count already say what happened.
const ComboMeter = ({ c }) => <div className={'qb-combo' + (c.n > 1 ? ' on' : '') + (c.end ? ' end' : '')} aria-hidden="true">
  {c.n > 1 && <><b key={c.n} className="qc-n">{c.n}</b><span className="qc-l">{c.end ? 'Hit combo' : 'Hit'}</span>{!c.end && <i key={c.at} className="qc-bar" style={{ '--ms': COMBO_MS + 'ms' }} />}</>}
</div>;
// Streak notches engraved along the bottom of a tag: one per day up to a week, then the count.
const Notches = ({ n }) => <span className="qt-notch"><span>{Array.from({ length: 7 }, (_, i) => <i key={i} className={i < Math.min(7, n) ? 'on' : ''} />)}</span><b>×{n}</b></span>;
const Screw = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="8.5" className="sc-h" /><path d="M7.5 9.5l7 7M9.5 7.5l7 7" className="sc-s" /></svg>;

// This week: seven memory cards, one per day. The LED bar fills with the quests cleared; a full
// day goes gold; today's LED breathes. Arrows step whole weeks back through the history.
// The habits' reading of a day: the LED is the share of quests cleared, gold when all are.
const questRead = s => k => { const l = habitsForDay(s, k), c = s.habitChecked[k] || {}, n = l.filter(h => c[h.id]).length;
  return { v: l.length ? n / l.length : 0, gold: l.length > 0 && n === l.length, aria: `${n} of ${l.length} cleared` }; };
// The week as memory cards. `read(day)` says what a card shows: { v (LED 0–1), gold, aria, tag?, dot? }.
// `future`: any day and any week ahead can be picked (Habits, like the app's planner); without it the
// strip stops at today (Health logs what happened).
function StageSelect({ s, day, setDay, read, title = 'This week', cls = 'qweek', future = false }) {
  const mon = mondayOf(day), week = Array.from({ length: 7 }, (_, i) => addDays(mon, i)), nextMon = addDays(mon, 7), rd = read || questRead(s);
  const jump = k => { setDay(!future && k > D.today ? D.today : k); sfx('clack'); buzz(6); };
  return <section className={'inst qweek slate' + (cls !== 'qweek' ? ' ' + cls : '')} aria-label={title}>
    <div className="inst-h"><span className="tabl"><span>{title}</span></span>
      <span className="inst-note qw-range">{fmtDay(week[0], { day: 'numeric', month: 'short' })} – {fmtDay(week[6], { day: 'numeric', month: 'short' })}</span>
      <span className="qw-step">{future && day !== D.today && <button type="button" className="ib qw-today" data-sel onClick={() => jump(D.today)}>Today</button>}
        <button type="button" className="ib" data-sel aria-label="Previous week" onClick={() => jump(addDays(day, -7))}><Icon n="left" s={18} /></button>
        <button type="button" className="ib" data-sel aria-label="Next week" disabled={!future && nextMon > D.today} onClick={() => jump(addDays(day, 7))}><Icon n="right" s={18} /></button></span></div>
    <div className="qw-row" role="group" aria-label="Pick a day">{week.map(k => {
      const fut = !future && k > D.today, r = rd(k), full = !fut && r.gold; // fut = locked (Health only)
      return <button key={k} type="button" data-sel aria-pressed={k === day} disabled={fut} className={'cart' + (k === day ? ' on' : '') + (k === D.today ? ' now' : '') + (full ? ' gold' : '')}
        aria-label={fmtDay(k, { weekday: 'long', day: 'numeric', month: 'long' }) + (fut ? '' : `: ${r.aria}`)} onClick={() => { if (k !== day) jump(k); }}>
        <span className="cart-sh" aria-hidden="true">
          <span className="cart-lbl"><em>{fmtDay(k, { weekday: 'short' })}</em><b>{dateOf(k).getDate()}</b>{r.tag && <i className="cart-tag">{r.tag}</i>}</span>
          {r.dot && !fut && <i className="cart-dot" />}
          <span className="cart-led"><i style={{ '--v': fut ? 0 : clamp01(r.v) }} /></span>
          <span className="cart-pins" />
        </span>
      </button>;
    })}</div>
  </section>;
}

// Urgent: hazard-striped plates with an LED that blinks red until it's done, then goes green.
function UrgentHook({ s, act, open, day }) {
  const urg = s.urgent.filter(u => urgentOn(u, day)), n = urg.filter(u => urgentDone(u, day)).length;
  return <section className="inst qurg slate" aria-label="Urgent">
    <div className="inst-h"><span className="tabl"><span>Urgent</span>{urg.length > 0 && <b>{n}/{urg.length}</b>}</span>
      <button type="button" className="pxbtn qu-add" data-sel onClick={() => { sfx('confirm'); open({ kind: 'urgent', day }); }}><Icon n="plus" s={16} />Add</button></div>
    {urg.length === 0 ? <p className="inst-note">Nothing urgent. Enjoy it.</p> :
      <ul className="ug-list">{urg.map(u => { const d = urgentDone(u, day); return <li key={u.id} className={'ug' + (d ? ' done' : '')}>
        <button type="button" role="checkbox" aria-checked={d} className="ug-tag" data-sel onClick={() => { if (!d) { sfx('stamp', .8); buzz([10, 30, 14]); } act.toggleUrgent(u, day); }}
          aria-label={`${u.text}, ${{ day: 'today', week: 'this week', everyday: 'every day' }[u.scope]}, +25 XP`}>
          <span className="ug-led" aria-hidden="true" />
          <span className="ug-txt" aria-hidden="true"><b>{u.text}</b><em>{{ day: 'Today', week: 'This week', everyday: 'Every day' }[u.scope]} · +25 XP</em></span>
          <span className="ug-stamp" aria-hidden="true">Done</span>
        </button>
        <button type="button" className="ib" data-sel aria-label={`Delete ${u.text}`} onClick={() => act.deleteUrgent(u)}><Icon n="trash" s={18} /></button>
      </li>; })}</ul>}
  </section>;
}

// The quest board: rails of chrome dog tags (one-day quests hang as paper luggage tags on string).
// Tap → the tag swings and flips to its stamped CLEARED back; quick clears chain into a combo.
// Chips filter with live counts and the tags glide to their new places (FLIP). Arrange folds the
// board into one rail: drag the grips or use the arrow keys; the screw opens the editor.
const QF = [['all', 'All'], ['open', 'Open'], ['done', 'Cleared'], ['imp', 'Important'], ['one', 'Today only']];
const qPass = (f, h, on) => f === 'all' || (f === 'open' ? !on : f === 'done' ? on : f === 'imp' ? !!h.important : !!h.dayOnly);
const FLIP_E = 'cubic-bezier(.16, 1, .3, 1)';
function QuestBoard({ s, act, open, day, combo: [c, hit] }) {
  const list = habitsForDay(s, day), hc = s.habitChecked[day] || {}, isT = day === D.today;
  const [f, setF] = useState('all'), [linger, setLinger] = useState([]), [arr, setArr] = useState(false), [sweep, setSweep] = useState(0), [fresh, setFresh] = useState(null), [pressing, setPressing] = useState(false);
  const refs = useRef({}), pos = useRef(null), known = useRef(null), lt = useRef(0), mounted = useRef(false), wasArr = useRef(false);
  const ro = useReorder(list.filter(h => !h.dayOnly), a => act.reorderHabits(a, day));
  const done = list.filter(h => hc[h.id]).length, total = list.length, cleared = total > 0 && done === total;
  const has = { imp: list.some(h => h.important), one: list.some(h => h.dayOnly) };
  // Times that overlap on this day get flagged, as the app does.
  const slots = list.map(h => slotOf(s, h, day)).filter(t => t.start && t.end && validTimeRange(t.start, t.end)).map(t => [timeMinutes(t.start), timeMinutes(t.end)]);
  const overlap = slots.some((x, i) => slots.slice(0, i).some(p => p[0] < x[1] && x[0] < p[1]));
  const shown = arr ? list : list.filter(h => qPass(f, h, !!hc[h.id]) || linger.includes(h.id)), ids = shown.map(h => h.id).join();
  useEffect(() => { mounted.current = true; return () => clearTimeout(lt.current); }, []);
  useEffect(() => { setF('all'); setLinger([]); }, [day]);
  // A quest that wasn't on the board a moment ago (just saved) slides out of the press and its
  // letters stamp in one by one.
  useEffect(() => {
    const now = list.map(h => h.id), k = known.current; known.current = { day, ids: now };
    if (!k || k.day !== day) return;
    const id = now.find(x => !k.ids.includes(x)); if (!id) return;
    const h = list.find(x => x.id === id), L = Math.min(16, h.name.replace(/\s/g, '').length);
    // Letters punch into metal, or ink onto a paper tag; then the tag's own stamp.
    const pp = h.dayOnly ? 1 : 0; setFresh(id); if (!RT.reduced()) for (let i = 0; i < L; i += 2) sfx('etch', pp, .34 + i * .055);
    sfx(pp ? 'paper' : 'stamp', pp ? 1 : .9, RT.reduced() ? 0 : .36 + L * .055); setTimeout(() => setFresh(x => x === id ? null : x), 2600);
  }, [list.map(h => h.id).join(), day]);
  // FLIP: every tag measures where it was and glides from there; new ones fade up. Not during an
  // arrange drag (the drag already moved them).
  useLayoutEffect(() => {
    const next = {}; shown.forEach(h => { const el = refs.current[h.id]; if (el) next[h.id] = [el.offsetLeft, el.offsetTop]; });
    const prev = pos.current, flipArr = wasArr.current !== arr; pos.current = next; wasArr.current = arr;
    if (!prev || RT.reduced() || (arr && !flipArr)) return;
    shown.forEach(h => {
      const el = refs.current[h.id], p = prev[h.id], q = next[h.id]; if (!el || !q || !el.animate) return;
      if (!p) el.animate([{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: FLIP_E });
      else if (p[0] !== q[0] || p[1] !== q[1]) el.animate([{ transform: `translate(${p[0] - q[0]}px, ${p[1] - q[1]}px)` }, { transform: 'none' }], { duration: 360, easing: FLIP_E });
    });
  }, [ids, arr, day]);
  const swing = (id, deg) => { const el = refs.current[id] && refs.current[id].querySelector('.qt-sw'); if (!el || RT.reduced() || !el.animate) return; el.animate([0, deg, -deg * .62, deg * .36, -deg * .16, 0].map(d => ({ transform: `rotate(${d}deg)` })), { duration: 900, easing: 'ease-out' }); };
  const tap = h => {
    // Metal tags clink like dog tags on a chain (pitch climbs with the combo); the paper tag flicks
    // and gets inked. Undo is a muted tap (metal) or a rustle (paper), never a "wrong" sound.
    const on = !hc[h.id], paper = !!h.dayOnly; act.toggleHabit(day, h, true); swing(h.id, on ? 7 : 4);
    if (on) {
      const n = hit(); sfx(paper ? 'paper' : 'tag', n);
      buzz(paper ? 6 : [8, 30, 6]); if (done + 1 === total) setSweep(x => x + 1);
    } else { sfx(paper ? 'paperOff' : 'tagOff'); buzz(5); }
    // Under a filter the tag stays a beat so you see it flip, then the board reflows.
    if (f !== 'all') { setLinger(l => l.includes(h.id) ? l : [...l, h.id]); clearTimeout(lt.current); lt.current = setTimeout(() => setLinger([]), 1100); }
  };
  const pick = k => { if (k === f) return; setF(k); setLinger([]); sfx('tick'); buzz(4); };
  const press = () => {
    if (pressing) return; setPressing(true); sfx('press'); buzz([6, 40, 16]);
    setTimeout(() => { setPressing(false); open({ kind: 'habit', day }); }, RT.reduced() ? 0 : 320);
  };
  const letters = name => { let i = 0; return name.split(' ').map((w, wi) => <React.Fragment key={wi}>{wi > 0 && ' '}<span className="qt-w">{[...w].map((ch, ci) => <span key={ci} className="qt-ltr" style={{ '--i': i++ }}>{ch}</span>)}</span></React.Fragment>); };
  const tag = h => {
    const on = !!hc[h.id], paper = !!h.dayOnly, st = paper ? 0 : streakAt(h.id, s.habitChecked, day), xp = h.important ? 30 : 20, grip = arr && !paper;
    return <li key={h.id} data-id={h.id} ref={el => { refs.current[h.id] = el; if (grip) ro.ref(h.id)(el); }} style={grip ? ro.style(h.id) : undefined}
      className={'qbt' + (on ? ' on' : '') + (paper ? ' paper' : '') + (h.important ? ' imp' : '') + (fresh === h.id ? ' fresh' : '') + (ro.dragging === h.id ? ' lift' : '')}>
      {arr && (grip ? <button type="button" className="grip" data-sel aria-label={`Move ${h.name}. Use arrow keys.`} {...ro.grip(h.id)}><Icon n="grip" s={18} /></button> : <span className="grip ghost" aria-hidden="true" />)}
      <span className="qt-sw">
        <i className={paper ? 'qt-string' : 'qt-chain'} aria-hidden="true" />
        <button type="button" role="checkbox" aria-checked={on} className="qt-tag" data-sel disabled={arr} onClick={() => tap(h)} onPointerEnter={e => { if (e.pointerType === 'mouse' && !arr) swing(h.id, 2.5); }}
          aria-label={`${h.name}${h.important ? ', important' : ''}${paper ? `, ${isT ? 'today' : 'this day'} only` : `, ${st} day streak`}, +${xp} XP`}>
          <span className="qt-card" aria-hidden="true">
            <span className="qt-face"><i className="qt-hole" />{h.important && <span className="qt-star"><Icon n="star" s={13} /></span>}
              <b>{fresh === h.id ? letters(h.name) : h.name}</b><em>+{xp} XP</em>{paper ? <em className="qt-one">{isT ? 'Today only' : 'Day only'}</em> : <Notches n={st} />}</span>
            <span className="qt-back"><i className="qt-hole" /><b>{h.name}</b><span className="qt-stamp">Cleared</span>{!paper && <Notches n={st} />}</span>
          </span>
        </button>
      </span>
      {!arr && (() => { const sl = slotOf(s, h, day), lb = rangeLabel(sl);
        // The time strip: its own button under the tag (the tag itself clears the quest). Tap → the editor, like the app's "Set time".
        return <button type="button" className={'qt-time' + (lb ? '' : ' none')} data-sel onClick={() => { sfx('confirm'); buzz(4); open({ kind: 'habit', h, day }); }}
          aria-label={lb ? `Time for ${h.name}: ${rangeSpoken(sl)}. Change` : `Set a time for ${h.name}`}><span className="qt-plate">{lb || '+ Set time'}</span></button>; })()}
      {arr && <button type="button" className="ib qt-screw" data-sel aria-label={`Edit ${h.name}`} onClick={() => { sfx('confirm'); open({ kind: 'habit', h, day }); }}><Screw /></button>}
    </li>;
  };
  const none = { open: 'Everything here is cleared.', done: 'Nothing cleared yet.', imp: 'No important quests.', one: 'No one-day quests.' };
  return <section className={'inst qboard slate' + (cleared ? ' clear' : '')} aria-label={isT ? 'Quests today' : `Quests, ${fmtDay(day)}`}>
    <div className="inst-h"><span className="tabl"><span>{isT ? 'Quests' : fmtDay(day)}</span><b className="qb-count"><span key={done} className={mounted.current ? 'roll' : ''}>{done}</span>/{total}</b></span>
      <ComboMeter c={c} />
      {total > 0 && <button type="button" className={'pxbtn qb-arr' + (arr ? ' hot' : '')} data-sel aria-pressed={arr} onClick={() => { setArr(a => !a); sfx(arr ? 'back' : 'confirm'); buzz(6); }}>{arr ? 'Done' : 'Arrange'}</button>}
    </div>
    {!arr && total > 0 && <div className="chips qb-chips" role="group" aria-label="Show">{QF.filter(([k]) => !(k in has) || has[k]).map(([k, l]) => <button key={k} type="button" className="chip" data-sel aria-pressed={f === k} onClick={() => pick(k)}>
      {k === 'one' && !isT ? 'Day only' : l}<span className="qb-n">{list.filter(h => qPass(k, h, !!hc[h.id])).length}</span></button>)}</div>}
    {!arr && overlap && <p className="qb-overlap"><Icon n="alert" s={15} />Some quest times overlap.</p>}
    <div className="qb-wrap">
      <ul className={'qb-list' + (arr ? ' arr' : '')}>{shown.map(tag)}
        {!arr && f === 'all' && <li className="qbt qb-pli" key="press"><button type="button" className={'qb-press' + (pressing ? ' down' : '')} data-sel onClick={press}>
          <span className="qp-head" aria-hidden="true"><i /><i /></span><span className="qp-blank" aria-hidden="true"><i className="qt-hole" /><Icon n="plus" s={20} /></span><span className="qp-l">New quest</span></button></li>}
      </ul>
      {sweep > 0 && <i key={sweep} className="qb-sweep" aria-hidden="true" />}
    </div>
    {total === 0 && <p className="inst-note">No quests {isT ? 'today' : 'this day'} yet. Press one out.</p>}
    {!arr && f !== 'all' && shown.length === 0 && <p className="inst-note">{none[f]}</p>}
    {cleared && !arr && <div className="qb-clear" role="status"><b>Stage clear</b><span>Every quest done {isT ? 'today' : 'this day'}.</span></div>}
    {arr && <div className="inst-foot"><span className="inst-note">Drag a grip, or focus it and use the arrow keys. The screw edits a quest.</span>
      <button type="button" className="pxbtn" data-sel onClick={press}><Icon n="plus" s={16} />New quest</button></div>}
  </section>;
}

// Stat grid: an RPG-style constellation of the everyday quests around the ISH core. Each ring
// fills with the streak toward the next milestone (7/14/30/60/100); passing one awakens the node
// (a burst and a chime). Links glow between neighbours both cleared today. Tap a node → its card
// grows out of it (clip-path iris from the node, the shared-element zoom) and shrinks back into it.
function StatGrid({ s, open }) {
  const hs = s.habits, T = D.today, hc = s.habitChecked[T] || {}, N = hs.length, CX = 160, CY = 158, R = 106, VW = 320, VH = 316;
  const [sel, setSel] = useState(null), [awake, setAwake] = useState({}), [msg, setMsg] = useState('');
  const stage = useRef(null), card = useRef(null), btns = useRef({}), prev = useRef(null), closing = useRef(false);
  const nodes = hs.map((h, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, N), st = streakOf(h.id, s.habitChecked), lv = MILES.filter(m => st >= m).length;
    const lo = lv ? MILES[lv - 1] : 0, hi = MILES[lv] || 0;
    return { h, x: CX + Math.cos(a) * R, y: CY + Math.sin(a) * R, st, lv, hi, p: hi ? (st - lo) / (hi - lo) : 1, on: !!hc[h.id] };
  });
  const links = N > 2 ? nodes.map((n, i) => ({ a: n, b: nodes[(i + 1) % N] })) : N === 2 ? [{ a: nodes[0], b: nodes[1] }] : [];
  useEffect(() => {
    const cur = Object.fromEntries(nodes.map(n => [n.h.id, n.lv])), p = prev.current; prev.current = cur;
    if (!p) return;
    const up = nodes.filter(n => p[n.h.id] !== undefined && n.lv > p[n.h.id]);
    if (!up.length) return;
    setAwake(a => ({ ...a, ...Object.fromEntries(up.map(n => [n.h.id, Date.now()])) }));
    sfx('awaken', 0, .2); buzz([10, 40, 10, 40, 30]); setMsg(`${up[0].h.name} awakened: ${MILES[up[0].lv - 1]} day streak.`);
  }, [nodes.map(n => n.h.id + n.lv).join()]);
  const show = n => {
    const st = stage.current.getBoundingClientRect(), b = btns.current[n.h.id].querySelector('.sg-orb').getBoundingClientRect();
    setSel({ id: n.h.id, x: b.left + b.width / 2 - st.left, y: b.top + b.height / 2 - st.top, r: b.width / 2 }); sfx('confirm'); buzz(6);
  };
  const iris = (el, rev) => { const W = el.offsetWidth, H = el.offsetHeight, far = Math.hypot(Math.max(sel.x, W - sel.x), Math.max(sel.y, H - sel.y)) + 8, k = [`circle(${sel.r}px at ${sel.x}px ${sel.y}px)`, `circle(${far}px at ${sel.x}px ${sel.y}px)`]; return (rev ? k.reverse() : k).map(c => ({ clipPath: c })); };
  useLayoutEffect(() => {
    const el = card.current; if (!sel || !el) return;
    el.querySelector('.sg-x').focus({ preventScroll: true });
    if (RT.reduced() || !el.animate) return;
    el.animate(iris(el), { duration: 360, easing: FLIP_E });
    el.querySelector('.sg-in').animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: 90, easing: FLIP_E, fill: 'backwards' });
  }, [sel && sel.id]);
  const hide = () => {
    const el = card.current, id = sel && sel.id; if (!el || closing.current) return;
    const fin = () => { closing.current = false; setSel(null); const b = btns.current[id]; if (b) b.focus({ preventScroll: true }); };
    sfx('back');
    if (RT.reduced() || !el.animate) return fin();
    closing.current = true; el.animate(iris(el, true), { duration: 230, easing: 'cubic-bezier(.5, 0, .75, 0)', fill: 'forwards' }).onfinish = fin;
  };
  const d = sel && nodes.find(n => n.h.id === sel.id), days = d ? Array.from({ length: 30 }, (_, i) => addDays(T, i - 29)) : [];
  const clears = d ? Object.keys(s.habitChecked).filter(k => (s.habitChecked[k] || {})[d.h.id]).length : 0, n30 = d ? days.filter(k => (s.habitChecked[k] || {})[d.h.id]).length : 0;
  const CIRC = 2 * Math.PI * 21;
  return <section className="inst sgrid slate" aria-label="Stat grid">
    <div className="inst-h"><span className="tabl"><span>Stat grid</span><b>LV {lvOf(s.xp)}</b></span><span className="inst-note sg-key">Rings fill to 7 · 14 · 30 · 60 · 100 days</span></div>
    {N === 0 ? <p className="inst-note">Add an everyday quest and it joins your grid.</p> :
      <div className="sg-stage" ref={stage}>
        <svg className="sg-svg" viewBox={`0 0 ${VW} ${VH}`} aria-hidden="true">
          <defs><pattern id="sg-dots" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M8 6v4M6 8h4" /></pattern>
            <radialGradient id="sg-core-g"><stop offset="0" className="c0" /><stop offset="1" className="c1" /></radialGradient></defs>
          <rect width={VW} height={VH} className="sg-bg" />
          <circle cx={CX} cy={CY} r={R} className="sg-orbit" />
          <circle cx={CX} cy={CY} r={R * .55} className="sg-orbit in" />
          {nodes.map(n => <line key={'s' + n.h.id} x1={CX} y1={CY} x2={n.x} y2={n.y} className={'sg-spoke' + (n.on ? ' on' : '')} />)}
          {links.map(l => <line key={'l' + l.a.h.id + l.b.h.id} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} className={'sg-link' + (l.a.on && l.b.on ? ' on' : '')} />)}
          <circle cx={CX} cy={CY} r="31" className="sg-core" />
          <text x={CX} y={CY + 1} className="sg-ish">ISH</text><text x={CX} y={CY + 15} className="sg-lv">LV {lvOf(s.xp)}</text>
        </svg>
        {nodes.map(n => <button key={n.h.id} ref={el => { btns.current[n.h.id] = el; }} type="button" data-sel className={'sg-node t' + Math.min(5, n.lv) + (n.on ? ' on' : '')}
          style={{ left: (n.x / VW * 100) + '%', top: (n.y / VH * 100) + '%' }} onClick={() => show(n)}
          aria-label={`${n.h.name}: ${n.st} day streak, level ${n.lv}${n.hi ? `, ${n.hi - n.st} to ${n.hi}` : ''}${n.on ? ', cleared today' : ''}. Open its stats`}>
          <span className="sg-orb" aria-hidden="true"><svg viewBox="0 0 50 50"><circle cx="25" cy="25" r="21" className="bg" /><circle cx="25" cy="25" r="21" className="fg" style={{ strokeDasharray: `${CIRC * n.p} ${CIRC}` }} /></svg>
            <b>{n.st}</b>{awake[n.h.id] && <i key={awake[n.h.id]} className="sg-burst" />}</span>
          <span className="sg-name" aria-hidden="true">{n.h.name}</span>
        </button>)}
        {d && <div className="sg-card" ref={card} role="group" aria-label={`${d.h.name}: stats`} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); hide(); } }}>
          <div className="sg-in">
            <div className="sg-ch"><span className={'sg-orb mini t' + Math.min(5, d.lv) + (d.on ? ' on' : '')} aria-hidden="true"><b>{d.lv}</b></span>
              <span className="sg-tt"><b>{d.h.name}</b><em>Level {d.lv}{d.hi ? ` · ${d.hi - d.st} days to ${d.hi}` : ' · maxed'}</em></span>
              <button type="button" className="ib sg-x" data-sel aria-label="Close stats" onClick={hide}><Icon n="x" s={18} /></button></div>
            <dl className="sg-stats">{[['Streak', d.st], ['Best', bestStreak(d.h.id, s.habitChecked)], ['Clears', clears], ['XP', clears * (d.h.important ? 30 : 20)]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <div className="sg-30"><span className="sg-sub">Last 30 days · {n30} cleared</span>
              <ol className="sg-days" aria-hidden="true">{days.map(k => <li key={k} className={((s.habitChecked[k] || {})[d.h.id] ? 'on' : '') + (k === T ? ' now' : '')} />)}</ol></div>
            <button type="button" className="pxbtn sg-edit" data-sel onClick={() => { sfx('confirm'); open({ kind: 'habit', h: d.h, day: T }); }}><Icon n="edit" s={16} />Edit quest</button>
          </div>
        </div>}
      </div>}
    <p className="sr-only" role="status">{msg}</p>
  </section>;
}

function Habits({ s, act, open }) {
  const [day, setDay] = useState(D.today), combo = useCombo();
  return <div className="qpage">
    <StageSelect s={s} day={day} setDay={setDay} future />
    <QuestBoard s={s} act={act} open={open} day={day} combo={combo} />
    <div className="q-side">
      <UrgentHook s={s} act={act} open={open} day={day} />
      <StatGrid s={s} open={open} />
    </div>
  </div>;
}

// ── STACK: inventory ──
function SuppEditor({ x, time: t0, onSave, onDelete }) {
  const [name, setName] = useState(x ? x.name : ''), [dose, setDose] = useState(x ? x.dose : ''), [time, setTime] = useState(x ? x.time : t0 || 'morning');
  return <form className="form" onSubmit={e => { e.preventDefault(); if (!name.trim()) return sfx('error'); onSave({ ...(x || { id: uid('s') }), name: name.trim(), dose: dose.trim(), time }); }}>
    <Field label="Item"><input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="e.g. Vitamin C" /></Field>
    <Field label="Dose"><input value={dose} onChange={e => setDose(e.target.value)} maxLength={20} placeholder="e.g. 500 mg" /></Field>
    <div className="field"><span>When</span><div className="chips">{[['morning', 'Morning'], ['evening', 'Evening']].map(([k, l]) => <button key={k} type="button" className={'chip' + (time === k ? ' on' : '')} aria-pressed={time === k} onClick={() => { setTime(k); sfx('tick'); }}>{l}</button>)}</div></div>
    <div className="row-btns">{x && <button type="button" className="pxbtn slate danger" onClick={() => onDelete(x)}>Delete</button>}<span className="glow"><button type="submit" className="pxbtn slate hot">Save</button></span></div>
  </form>;
}
// The Stack page (round 7): today's pill case, AM and PM (the hero: open a lid = taken; all taken →
// the latch snaps shut). Ali: today only, no week view. Kive patterns: chips
// with live counts and a FLIP reflow, drag to organize (Arrange: drag a compartment to the other
// row or along its row; keys: ←/→ along, ↑/↓ between AM and PM), batch counters.
const TIMES = [['morning', 'AM', 'Morning'], ['evening', 'PM', 'Evening']];
function StackCase({ s, act, open }) {
  const T = D.today, sc = s.suppChecked[T] || {}, all = s.supps.length > 0 && s.supps.every(x => sc[x.id]), done = s.supps.filter(x => sc[x.id]).length;
  const [f, setF] = useState('all'), [arr, setArr] = useState(false), [drag, setDrag] = useState(null), [fresh, setFresh] = useState(null), [msg, setMsg] = useState(''), [shutK, setShutK] = useState(0), [adding, setAdding] = useState(null);
  const cells = useRef({}), rowEls = useRef({}), pos = useRef(null), known = useRef(null), wasArr = useRef(false), moved = useRef(false), keep = useRef(null), landed = useRef(null);
  const rowOf = t => s.supps.filter(x => x.time === t), idxOf = x => rowOf(x.time).findIndex(y => y.id === x.id);
  const rows = TIMES.filter(([t]) => f === 'all' || f === t), ids = rows.map(([t]) => rowOf(t).map(x => x.id).join()).join('|');
  const cnt = t => { const xs = t === 'all' ? s.supps : rowOf(t); return [xs.filter(x => sc[x.id]).length, xs.length]; };
  const nCols = Math.max(3, Math.min(4, Math.max(...TIMES.map(([t]) => rowOf(t).length)) + (arr ? 0 : 1))); // one grid for both rows: same-size compartments
  // A new item (just saved) slides into its row and its lid drops shut.
  useEffect(() => {
    const now = s.supps.map(x => x.id), k = known.current; known.current = now; if (!k) return;
    const id = now.find(x => !k.includes(x)); if (!id) return;
    setFresh(id); sfx('lid', 1, RT.reduced() ? 0 : .3); setTimeout(() => setFresh(x => x === id ? null : x), 1400);
  }, [s.supps.map(x => x.id).join()]);
  // FLIP: compartments glide to their new places (chips, keyboard moves, Arrange on/off); a dropped
  // one lands from where it was let go.
  useLayoutEffect(() => {
    const next = {}; s.supps.forEach(x => { const el = cells.current[x.id]; if (el && el.isConnected) next[x.id] = [el.offsetLeft, el.offsetTop]; });
    const prev = pos.current, L = landed.current; pos.current = next; landed.current = null; wasArr.current = arr;
    if (keep.current) { const el = cells.current[keep.current]; keep.current = null; if (el) { const b = el.querySelector('.pb-btn'); if (b) b.focus({ preventScroll: true }); } }
    if (!prev || RT.reduced()) return;
    Object.keys(next).forEach(id => {
      const el = cells.current[id], q = next[id], p = L && L.id === id ? [L.x, L.y] : prev[id]; if (!el || !el.animate) return;
      if (!p) { if (known.current && !known.current.includes(id)) return; // brand new: its own slide-in (.fresh) plays, not this fade
        el.animate([{ opacity: 0, transform: 'scale(.88)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: FLIP_E }); }
      else if (p[0] !== q[0] || p[1] !== q[1]) el.animate([{ transform: `translate(${p[0] - q[0]}px, ${p[1] - q[1]}px)` }, { transform: 'none' }], { duration: 340, easing: FLIP_E });
    });
  }, [ids, f, arr]);
  const tap = x => {
    if (arr) return;
    const on = !sc[x.id]; act.toggleSupp(x, true); sfx('lid', on ? 0 : 1); if (on) sfx('pills', 0, .05); buzz(on ? 8 : 5);
    if (on && s.supps.every(y => y.id === x.id || sc[y.id])) setTimeout(() => { sfx('latch'); buzz([10, 30, 16]); setShutK(k => k + 1); act.react('stack'); }, 260);
  };
  const commit = (id, t, i, how) => {
    const x = s.supps.find(y => y.id === id); if (!x) return;
    const rest = s.supps.filter(y => y.id !== id), row = rest.filter(y => y.time === t), at = Math.max(0, Math.min(row.length, i));
    row.splice(at, 0, { ...x, time: t });
    act.arrangeSupps(TIMES.flatMap(([tt]) => tt === t ? row : rest.filter(y => y.time === tt)));
    setMsg(`${x.name} moved to ${t === 'morning' ? 'AM' : 'PM'}, position ${at + 1} of ${row.length}.`);
    if (how === 'key') keep.current = id;
  };
  // Where a dragged compartment would land: the nearest row, then reading order inside it (rows can wrap).
  const target = (d, px, py) => {
    let best = null; for (const [t] of TIMES) { const r = d.rows[t]; if (!r) continue; const dist = py < r.top ? r.top - py : py > r.bottom ? py - r.bottom : 0; if (!best || dist < best.dist) best = { t, dist }; }
    if (!best) return d.to;
    let i = 0; rowOf(best.t).forEach(y => { if (y.id === d.id) return; const r = d.rects[y.id]; if (!r) return; const cy = r.top + r.height / 2; if (cy < py - r.height / 2 || (Math.abs(cy - py) <= r.height / 2 && r.left + r.width / 2 < px)) i++; });
    return { t: best.t, i };
  };
  const dragProps = x => !arr ? {} : {
    onPointerDown: e => {
      if (e.button > 0) return; e.currentTarget.setPointerCapture(e.pointerId);
      const rects = {}; s.supps.forEach(y => { const el = cells.current[y.id]; if (el) rects[y.id] = el.getBoundingClientRect(); });
      const rws = {}; TIMES.forEach(([t]) => { const el = rowEls.current[t]; if (el) rws[t] = el.getBoundingClientRect(); });
      setDrag({ id: x.id, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, live: false, rects, rows: rws, to: { t: x.time, i: idxOf(x) } });
    },
    onPointerMove: e => {
      if (!drag || drag.id !== x.id) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0, live = drag.live || Math.hypot(dx, dy) > 6;
      if (live && !drag.live) { sfx('tick'); buzz(6); }
      const to = live ? target(drag, e.clientX, e.clientY) : drag.to;
      if (live && (to.t !== drag.to.t || to.i !== drag.to.i)) sfx('tick');
      setDrag({ ...drag, dx, dy, live, to });
    },
    onPointerUp: () => {
      if (!drag || drag.id !== x.id) return; const d = drag; setDrag(null); if (!d.live) return;
      moved.current = true; const el = cells.current[x.id];
      if (d.to.t !== x.time || d.to.i !== idxOf(x)) { if (el) landed.current = { id: x.id, x: el.offsetLeft + d.dx, y: el.offsetTop + d.dy }; commit(x.id, d.to.t, d.to.i, 'drag'); sfx('lid', 1); buzz(10); }
      else sfx('back');
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: e => {
      const i = idxOf(x), n = t => rowOf(t).length; let to = null;
      if (e.key === 'ArrowLeft' && i > 0) to = [x.time, i - 1];
      else if (e.key === 'ArrowRight' && i < n(x.time) - 1) to = [x.time, i + 1];
      else if (e.key === 'ArrowUp' && x.time === 'evening') to = ['morning', Math.min(i, n('morning'))];
      else if (e.key === 'ArrowDown' && x.time === 'morning') to = ['evening', Math.min(i, n('evening'))];
      if (!to) return; e.preventDefault(); commit(x.id, to[0], to[1], 'key'); sfx('tick');
    },
  };
  const add = t => { if (adding) return; setAdding(t); sfx('lid'); buzz(6); setTimeout(() => { setAdding(null); open({ kind: 'supp', time: t }); }, RT.reduced() ? 0 : 240); };
  const cell = (x, t) => {
    const on = !!sc[x.id], d = drag && drag.id === x.id && drag.live ? drag : null, gi = s.supps.findIndex(y => y.id === x.id);
    return <li key={x.id} data-id={x.id} ref={el => { cells.current[x.id] = el; }} className={'pb-cell' + (d ? ' lift' : '') + (fresh === x.id ? ' fresh' : '')}
      style={d ? { transform: `translate(${d.dx}px, ${d.dy}px)`, zIndex: 6 } : undefined}>
      <button type="button" className="pb-btn" data-sel {...dragProps(x)} onClick={() => { if (moved.current) { moved.current = false; return; } tap(x); }}
        {...(arr ? { 'aria-roledescription': 'movable compartment', 'aria-label': `${x.name}, ${t === 'morning' ? 'AM' : 'PM'}. Drag, or use the arrow keys: left and right along the row, up and down between AM and PM.` }
          : { role: 'checkbox', 'aria-checked': on, 'aria-label': `${x.name}, ${x.dose}, ${t === 'morning' ? 'morning' : 'evening'}` })}>
        <span className="pb-tray" aria-hidden="true"><i className={'pb-pill c' + (gi % 5)} /><svg className="pb-ok" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
        <span className="pb-lid" aria-hidden="true" />
      </button>
      <span className="pb-n" aria-hidden="true">{x.name}</span><span className="pb-d" aria-hidden="true">{x.dose}</span>
      {arr && <button type="button" className="ib pbx-screw" data-sel aria-label={`Edit ${x.name}`} onClick={() => { sfx('confirm'); open({ kind: 'supp', x }); }}><Screw /></button>}
    </li>;
  };
  const slot = k => <li key={k} className="pb-cell pbx-slot" aria-hidden="true"><span className="pb-btn" /></li>;
  return <section className={'inst pbx slate' + (arr ? ' arr' : '') + (all ? ' all' : '')} aria-label="Today's case">
    <div className="inst-h"><span className="tabl"><span>Today</span><b className="qb-count"><span key={done} className={shutK || pos.current ? 'roll' : ''}>{done}</span>/{s.supps.length}</b></span>
      {s.supps.length > 0 && <button type="button" className={'pxbtn qb-arr' + (arr ? ' hot' : '')} data-sel aria-pressed={arr} onClick={() => { setArr(a => !a); setDrag(null); sfx(arr ? 'back' : 'confirm'); buzz(6); }}>{arr ? 'Done' : 'Arrange'}</button>}</div>
    {!arr && s.supps.length > 0 && <div className="chips qb-chips" role="group" aria-label="Show">{[['all', 'All'], ['morning', 'AM'], ['evening', 'PM']].map(([k, l]) => { const [n, of] = cnt(k);
      return <button key={k} type="button" className="chip" data-sel aria-pressed={f === k} onClick={() => { if (k !== f) { setF(k); sfx('tick'); buzz(4); } }}>{l}<span className="qb-n">{n}/{of}</span></button>; })}</div>}
    <div className={'pb-case' + (all ? ' shut' : '')}>
      <div className="pb-rows pbx-rows">{rows.map(([t, l, L]) => { const xs = rowOf(t), d = drag && drag.live ? drag : null, showSlot = d && d.to.t === t && !(d.to.t === (s.supps.find(y => y.id === d.id) || {}).time && d.to.i === idxOf(s.supps.find(y => y.id === d.id)));
        // The drop slot sits at the target index counted without the compartment being dragged.
        const items = []; let k = 0; xs.forEach(x => { const mine = !!d && x.id === d.id; if (showSlot && !mine && k === d.to.i) items.push(slot('slot')); if (!mine) k++; items.push(cell(x, t)); });
        if (showSlot && !items.some(e => e.key === 'slot')) items.push(slot('slot'));
        return <div key={t} className={'pb-row' + (d && d.to.t === t ? ' over' : '')} data-t={t} ref={el => { rowEls.current[t] = el; }}>
          <span className="pb-t" aria-hidden="true">{l}</span>
          <ul className="pb-cells" style={{ '--n': nCols }} aria-label={L}>{items}
            {!arr && <li className="pb-cell pbx-addli" key="add"><button type="button" className={'pb-btn pbx-add' + (adding === t ? ' pop' : '')} data-sel aria-label={`Add to ${L.toLowerCase()}`} onClick={() => add(t)}>
              <span className="pb-tray" aria-hidden="true"><Icon n="plus" s={20} /></span><span className="pb-lid" aria-hidden="true" /></button><span className="pb-n" aria-hidden="true">Add</span></li>}
          </ul>
        </div>; })}</div>
      <span className={'pb-latch' + (shutK && all ? ' snap' : '')} key={'latch' + shutK} aria-hidden="true"><i /></span>
      {shutK > 0 && all && <i key={'sw' + shutK} className="qb-sweep" aria-hidden="true" />}
    </div>
    {s.supps.length === 0 && <p className="inst-note">Your case is empty. Add what you take, morning or evening.</p>}
    {all && !arr && <div className="qb-clear pbx-clear" role="status"><b>All taken</b><span>Latched for today.</span></div>}
    {arr && <p className="inst-note">Drag a compartment to the other row to move it between AM and PM, or along its row to reorder. Keys: focus one, then ← → along the row, ↑ ↓ between AM and PM. The screw edits it.</p>}
    <p className="sr-only" role="status">{msg}</p>
  </section>;
}

function Stack({ s, act, open }) {
  return <div className="spage"><StackCase s={s} act={act} open={open} /></div>;
}

// ── PROGRESS: gallery ──
// Neutral pixel-figure placeholder (never a real photo); shoulders widen a pixel every other slot so Lapse reads.
function figRects(i) {
  const r = [], s = 5 + Math.min(3, Math.floor(i / 2)), px = (x, y, w = 1, h = 1) => r.push(`M${x} ${y}h${w}v${h}h${-w}z`);
  px(10, 3, 4, 1); px(9, 4, 6, 4); px(10, 8, 4, 1); px(11, 9, 2, 1);                      // head, neck
  for (let y = 10; y < 20; y++) { const w = Math.round(s - (s - 4) * Math.min(1, (y - 10) / 8)); px(12 - w, y, w * 2); } // torso
  px(12 - s - 2, 11, 2, 8); px(12 + s, 11, 2, 8); px(12 - s - 2, 19, 2, 1); px(12 + s, 19, 2, 1); // arms, hands
  px(8, 20, 4, 10); px(13, 20, 4, 10); px(7, 30, 5, 1); px(13, 30, 5, 1);                 // legs, feet
  return r.join('');
}
function Photo({ p, i = 0 }) {
  if (p && p.url) return <img className="photo" src={p.url} alt={`Progress photo, ${fmtDay(p.date)}`} />;
  return <svg className="photo ph" viewBox="0 0 24 32" preserveAspectRatio="xMidYMid meet" shapeRendering="crispEdges" role="img" aria-label={`Placeholder photo, ${p ? fmtDay(p.date) : ''}`}>
    <rect width="24" height="32" className="ph-bg" /><rect y="31" width="24" height="1" className="ph-floor" />
    <path className="ph-fig" d={figRects(i)} />
  </svg>;
}
// ── PROGRESS (round 8, step 5): the memory card ──
// Ali's body photos as saves on a memory card. The app's features (data wins): save or replace
// today's photo, Day one vs Latest with a draggable divider, a full-screen viewer (swipe, that
// day's weight, delete with an armed confirm), the month, back up everything. The looks: a
// camcorder compare window driven by a jog-shuttle dial, floating save icons, a contact sheet.
const weightOn = (s, k) => { let best = null, bd = 3.6; const t = dateOf(k); for (const x of s.bwLog) { const d = Math.abs(dateOf(x.date) - t) / 864e5; if (d < bd) { bd = d; best = x.weight; } } return best; };
const lbs = w => w == null ? 'no weigh-in' : w.toFixed(1) + ' lb';
const camStamp = k => `'${k.slice(2, 4)} ${k.slice(5, 7)} ${k.slice(8, 10)}`; // a film camera's orange date imprint
const pad2 = n => String(n).padStart(2, '0'), shortDay = k => fmtDay(k, { day: 'numeric', month: 'short' });
const sortedPhotos = s => s.bodyIndex.slice().sort((a, b) => a.date < b.date ? -1 : 1);

function WeightStrip({ s, a, b }) {
  const bw = s.bwLog; if (bw.length < 2) return null;
  const W = 300, H = 46, t0 = dateOf(bw[0].date), t1 = dateOf(bw[bw.length - 1].date), ws = bw.map(x => x.weight), lo = Math.min(...ws), hi = Math.max(...ws);
  const X = k => Math.max(0, Math.min(1, (dateOf(k) - t0) / Math.max(1, t1 - t0))), Y = w => 5 + (hi - w) / Math.max(.1, hi - lo) * (H - 10);
  const d = bw.map((x, i) => (i ? 'L' : 'M') + (X(x.date) * W).toFixed(1) + ' ' + Y(x.weight).toFixed(1)).join(' ');
  return <div className="cmp-strip" role="img" aria-label={`Weight from ${fmtDay(bw[0].date)} to ${fmtDay(bw[bw.length - 1].date)}: ${bw[0].weight} to ${bw[bw.length - 1].weight} lb`}>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true"><path d={d} className="ws-line" vectorEffect="non-scaling-stroke" /></svg>
    <i className="ws-m a" style={{ left: X(a) * 100 + '%' }} aria-hidden="true"><b>B</b></i><i className="ws-m b" style={{ left: X(b) * 100 + '%' }} aria-hidden="true"><b>A</b></i>
  </div>;
}

// Before | After through a camcorder window. The divider is a chrome grip: drag it 1:1 (a soft
// magnet at the middle), double-click to centre; a real range input carries the keyboard.
function CompareWindow({ s, ph, ai, bi, wipe, setWipe, tweenWipe, osd, open }) {
  const box = useRef(), drag = useRef(false);
  if (ph.length < 2) return <section className="inst cmpw slate" aria-label="Compare">
    <div className="inst-h"><span className="tabl"><span>Compare</span></span></div>
    {ph.length === 1 && <div className="cmp-win one"><div className="cmp-a"><Photo p={ph[0]} i={0} /></div><span className="cmp-tag a">Day one · {shortDay(ph[0].date)}</span></div>}
    <p className="empty">{ph.length ? 'Save another day to compare.' : 'No save data. Save today’s photo to start.'}</p>
    {!ph.length && <span className="glow cta-w"><button type="button" className="cta slate" data-sel onClick={() => open({ kind: 'photo' })}><Icon n="camera" />Save today’s photo</button></span>}
  </section>;
  const A = ph[ai], B = ph[bi], wa = weightOn(s, A.date), wb = weightOn(s, B.date), dw = wa != null && wb != null ? Math.round((wb - wa) * 10) / 10 : null;
  const at = e => { const r = box.current.getBoundingClientRect(); let v = (e.clientX - r.left) / r.width * 100; v = Math.max(0, Math.min(100, v)); if (Math.abs(v - 50) < 3) v = 50; return Math.round(v * 10) / 10; };
  const down = e => { if (e.pointerType === 'mouse' && e.button !== 0) return; drag.current = true; try { box.current.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } setWipe(at(e)); box.current.querySelector('.cmp-in').focus({ preventScroll: true }); };
  const move = e => { if (!drag.current) return; const v = at(e); if (v === 50 && Math.round(wipe) !== 50) { sfx('detent', 0); buzz(3); } setWipe(v); };
  const up = () => { drag.current = false; };
  const tagA = ai === 0 ? 'Day one' : shortDay(A.date), tagB = bi === ph.length - 1 ? 'Latest' : shortDay(B.date);
  return <section className="inst cmpw slate" aria-label="Compare">
    <div className="inst-h"><span className="tabl"><span>Compare</span><b>{tagA} → {tagB}</b></span></div>
    <div className={'cmp-win' + (osd ? ' live' : '')} ref={box} style={{ '--w': wipe + '%' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onDoubleClick={() => { tweenWipe(50); sfx('tick'); }}>
      <div className="cmp-a"><Photo p={A} i={ai} /></div>
      <div className="cmp-b"><Photo p={B} i={bi} /></div>
      <span className="cmp-tag a" aria-hidden="true">Before · {tagA}</span><span className="cmp-tag b" aria-hidden="true">After · {tagB}</span>
      <span className="cmp-div" aria-hidden="true"><i className="cmp-grip" /></span>
      {osd && <span className="cmp-osd" aria-hidden="true"><b>{osd}</b><em>{camStamp(B.date)}</em></span>}
      <input className="cmp-in" type="range" min="0" max="100" step="1" value={Math.round(wipe)} onChange={e => setWipe(+e.target.value)}
        aria-label="Before and after divider" aria-valuetext={`${Math.round(wipe)}% of the window shows before`} />
    </div>
    <div className="cmp-foot">
      <span className="cmp-side"><b>{fmtDay(A.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b><em>{lbs(wa)}</em></span>
      {dw != null && <span className={'cmp-delta' + (dw > 0 ? ' up' : '')}>{dw > 0 ? '+' : dw < 0 ? '−' : '±'}{Math.abs(dw).toFixed(1)} lb</span>}
      <span className="cmp-side r"><b>{fmtDay(B.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b><em>{lbs(wb)}</em></span>
    </div>
    <WeightStrip s={s} a={A.date} b={B.date} />
  </section>;
}

// The time-lapse as a camcorder jog-shuttle dial. Inner wheel (jog): turn it and every 30° is one
// photo, with a detent. Outer ring (shuttle): twist it and the lapse plays that way, faster the
// further it turns (×1 ×2 ×4); let go and it springs back to stop. Play in the middle.
function JogShuttle({ n, i, step, held, setHeld, play, setPlay, kspd, setKspd, sp, date }) {
  const jog = useRef(), ring = useRef(), J = useRef({ a: 0, acc: 0, drag: null }), RG = useRef({ drag: null, lvl: 0 });
  const [jogA, setJogA] = useState(0), [ringA, setRingA] = useState(0), [rDrag, setRDrag] = useState(false);
  const angleOf = (e, el) => { const r = el.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; };
  const norm180 = d => { while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
  const jStep = d => { if (step(d)) { sfx('detent', .35); buzz(3); } };
  const jDown = e => { e.stopPropagation(); if (e.pointerType === 'mouse' && e.button !== 0) return; try { jog.current.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } J.current.drag = angleOf(e, jog.current); J.current.acc = 0; setPlay(false); setKspd(0); jog.current.focus({ preventScroll: true }); };
  const jMove = e => { const S = J.current; if (S.drag == null) return; const a = angleOf(e, jog.current), d = norm180(a - S.drag); S.drag = a; S.a += d; setJogA(S.a); S.acc += d;
    while (Math.abs(S.acc) >= 30) { const sg = Math.sign(S.acc); S.acc -= sg * 30; jStep(sg); } };
  const jUp = () => { J.current.drag = null; };
  const lvlOf = a => { const m = Math.abs(a); return m < 12 ? 0 : m < 40 ? 1 : m < 68 ? 2 : 4; };
  const rDown = e => { if (e.pointerType === 'mouse' && e.button !== 0) return; try { ring.current.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ } RG.current.drag = angleOf(e, ring.current) - ringA; setRDrag(true); setPlay(false); setKspd(0); };
  const rMove = e => { const S = RG.current; if (S.drag == null) return; const a = Math.max(-90, Math.min(90, norm180(angleOf(e, ring.current) - S.drag))); setRingA(a);
    const sp2 = Math.sign(a) * lvlOf(a); if (sp2 !== S.lvl) { S.lvl = sp2; setHeld(sp2); if (sp2) { sfx('shuttle', Math.abs(sp2) / 4); buzz(6); } } };
  const rUp = () => { const S = RG.current; if (S.drag == null) return; S.drag = null; S.lvl = 0; setRDrag(false); setRingA(0); setHeld(0); };
  const key = e => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 'ArrowLeft' || k === 'ArrowDown') { setPlay(false); setKspd(0); jStep(-1); setJogA(a => a - 30); }
    else if (k === 'ArrowRight' || k === 'ArrowUp') { setPlay(false); setKspd(0); jStep(1); setJogA(a => a + 30); }
    else if (k === ' ' && e.target === jog.current) { setKspd(0); setPlay(p => !p); sfx(play ? 'back' : 'shuttle', .25); }
    else if (k === 'j') { setPlay(false); setKspd(v => v < 0 ? Math.max(-4, v * 2) : -1); sfx('shuttle', .3); }
    else if (k === 'l') { setPlay(false); setKspd(v => v > 0 ? Math.min(4, v * 2) : 1); sfx('shuttle', .3); }
    else if (k === 'k') { setPlay(false); setKspd(0); sfx('back'); }
    else return;
    e.preventDefault();
  };
  const ticks = []; for (let a = -90; a <= 90; a += 15) ticks.push(<i key={a} className={'js-tk' + (a % 45 === 0 ? ' maj' : '')} style={{ '--a': a + 'deg' }} />);
  return <section className="inst jogs slate" aria-label="Time-lapse" onKeyDown={key}>
    <div className="inst-h"><span className="tabl"><span>Time-lapse</span><b>{pad2(i + 1)}/{pad2(n)}</b></span><span className={'js-spd' + (sp ? ' on' : '')} aria-live="polite">{sp ? (sp > 0 ? '▶' : '◀') + ' ×' + Math.abs(sp) : 'Stopped'}</span></div>
    <div className="js-body">
      <div className="js-dial">
        <span className="js-ticks" aria-hidden="true">{ticks}<b className="js-lbl l">◀◀</b><b className="js-lbl r">▶▶</b></span>
        <div className={'js-ring' + (rDrag ? ' drag' : '')} ref={ring} style={{ '--r': ringA + 'deg' }} onPointerDown={rDown} onPointerMove={rMove} onPointerUp={rUp} onPointerCancel={rUp} aria-hidden="true">
          <i className="js-nub" />
        </div>
        <div className="js-jog" ref={jog} tabIndex={0} role="slider" aria-label="Photo" aria-valuemin={1} aria-valuemax={n} aria-valuenow={i + 1} aria-valuetext={`Save ${i + 1} of ${n}, ${fmtDay(date)}`}
          style={{ '--j': jogA + 'deg' }} onPointerDown={jDown} onPointerMove={jMove} onPointerUp={jUp} onPointerCancel={jUp}>
          <i className="js-dimple" aria-hidden="true" />
        </div>
        <button type="button" className={'js-play' + (play ? ' on' : '')} aria-pressed={play} aria-label={play ? 'Pause the time-lapse' : 'Play the time-lapse'}
          onPointerDown={e => e.stopPropagation()} onClick={() => { setKspd(0); setPlay(p => !p); sfx(play ? 'back' : 'shuttle', .25); }}><Icon n={play ? 'pause' : 'play'} s={18} /></button>
      </div>
      <p className="inst-note js-help">Turn the inner wheel to step a photo. Twist the outer ring to play: the further, the faster. Keys: ← → step, J K L shuttle, Space plays.</p>
    </div>
  </section>;
}

// The photos as saves on a memory card: floating save icons over a reflective floor (each bobs on
// its own beat; the picked one spins once). Tap = After; "Set as Before" for the other side.
function MemoryCard({ s, ph, ai, bi, pickA, pickB, onSaved, open }) {
  const [f, setF] = useState(Math.max(0, bi)), [spin, setSpin] = useState(null), [saving, setSaving] = useState(false), [fresh, setFresh] = useState(null);
  const list = useRef(), known = useRef(null), sig = ph.map(p => p.date + (p.url ? '*' : '')).join();
  const fi = Math.min(f, ph.length - 1), P = ph[fi], hasToday = ph.some(p => p.date === D.today);
  useEffect(() => { // a new save: "saving…", then its icon materializes in the slot
    const k = known.current, cur = sig.split(','); known.current = cur; if (!k) return;
    const nw = cur.find(x => x && x.startsWith(D.today) && !k.includes(x)); if (!nw) return; // only today's save (an undo of a delete isn't a save)
    const date = nw.replace('*', ''), j = ph.findIndex(p => p.date === date);
    setSaving(true); sfx('cardsave'); buzz([6, 30, 6, 30, 6]);
    const t1 = setTimeout(() => { setSaving(false); setFresh(date); setF(j); onSaved(date); }, RT.reduced() ? 0 : 600), t2 = setTimeout(() => setFresh(null), 1700);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [sig]);
  const first = useRef(true);
  useEffect(() => { // keep the focused save in view by scrolling the row only (never the page)
    const row = list.current, el = row && row.children[fi]; if (!el) return;
    if (!first.current && el.offsetLeft >= row.scrollLeft + 18 && el.offsetLeft + el.offsetWidth <= row.scrollLeft + row.clientWidth - 18) return; // in view: leave it (a tap must land where it started)
    const left = Math.max(0, el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2);
    row.scrollTo({ left, behavior: first.current || RT.reduced() ? 'auto' : 'smooth' }); first.current = false;
  }, [fi, ph.length]);
  const twirl = i => { setSpin(i); setTimeout(() => setSpin(x => x === i ? null : x), 650); };
  const key = e => {
    let j = fi; if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j++; else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j--; else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = ph.length - 1;
    else if (e.key === 'Enter' || e.key === ' ') { pickB(fi); twirl(fi); e.preventDefault(); return; } else if (e.key.toLowerCase() === 'b') { pickA(fi); twirl(fi); e.preventDefault(); return; } else return;
    e.preventDefault(); j = Math.max(0, Math.min(ph.length - 1, j)); if (j !== fi) { setF(j); sfx('tick'); setTimeout(() => list.current && list.current.children[j] && list.current.children[j].focus(), 0); }
  };
  // capacity: one block per week since the first save, filled when that week has a photo
  const weeks = []; if (ph.length) { const m0 = mondayOf(ph[0].date), mT = mondayOf(D.today); for (let k = m0; k <= mT; k = addDays(k, 7)) weeks.push(k); }
  const got = new Set(ph.map(p => mondayOf(p.date))), shownW = weeks.slice(-26), nGot = weeks.filter(k => got.has(k)).length;
  return <section className={'inst mcard slate' + (saving ? ' saving' : '')} aria-label="Memory card">
    <div className="inst-h"><span className="tabl"><span>Memory card</span><b>{ph.length} {ph.length === 1 ? 'save' : 'saves'}</b></span>
      <span className="glow"><button type="button" className="pxbtn slate hot" data-sel onClick={() => open({ kind: 'photo' })}><Icon n="camera" s={16} />{hasToday ? 'Replace today’s photo' : 'Save today’s photo'}</button></span></div>
    <div className="mc-stage">
      <span className="mc-label" aria-hidden="true"><b>ISH</b><em>Body log</em></span>
      {ph.length === 0 ? <p className="mc-empty">No save data. Save today’s photo to start.</p> :
        <ul className="mc-row" ref={list} role="listbox" aria-label="Saves. Enter sets After, B sets Before" aria-orientation="horizontal" onKeyDown={key}>{ph.map((p, i) =>
          <li key={p.date} role="option" aria-selected={i === bi} tabIndex={i === fi ? 0 : -1} data-date={p.date}
            aria-label={`Save ${i + 1}, ${fmtDay(p.date)}, ${lbs(weightOn(s, p.date))}${i === ai ? ', before' : ''}${i === bi ? ', after' : ''}`}
            className={'mc-save' + (i === fi ? ' focus' : '') + (i === bi ? ' after' : '') + (i === ai ? ' before' : '') + (spin === i ? ' spin' : '') + (fresh === p.date ? ' fresh' : '')} style={{ '--d': (i % 5) * -.7 + 's' }}
            onFocus={() => setF(i)} onClick={() => { setF(i); pickB(i); twirl(i); }}>
            <span className="mc-icon" aria-hidden="true"><span className="mc-frame"><Photo p={p} i={i} /></span></span>
            <span className="mc-l" aria-hidden="true"><b>{shortDay(p.date)}</b><em>{weightOn(s, p.date) != null ? weightOn(s, p.date).toFixed(1) : '—'}</em></span>
            {(i === ai || i === bi) && <span className="mc-chips" aria-hidden="true">{i === ai && <i className="mc-chip a">Before</i>}{i === bi && <i className="mc-chip b">After</i>}</span>}
          </li>)}</ul>}
      {saving && <div className="mc-saving" role="status"><b>Saving…</b><span>Don’t remove the memory card.</span><i className="mc-bar" /></div>}
    </div>
    {P && <div className="mcs-info">
      <span className="mc-n">Save {pad2(fi + 1)}</span><b>{fmtDay(P.date, { weekday: 'short', day: 'numeric', month: 'short' })}</b><em>{lbs(weightOn(s, P.date))}</em>
      <span className="mc-acts">
        <button type="button" className="pxbtn slate" data-sel disabled={fi === ai} onClick={() => { pickA(fi); twirl(fi); }}>Set as Before</button>
        <button type="button" className="pxbtn slate" data-sel onClick={() => open({ kind: 'viewer', date: P.date })}>Open</button>
      </span>
    </div>}
    {weeks.length > 0 && <div className="mc-cap" role="img" aria-label={`${nGot} of ${weeks.length} weeks have a photo`}>
      <span className="mc-cap-l" aria-hidden="true">Weeks saved</span>
      <span className="mcs-blocks" aria-hidden="true">{shownW.map(k => <i key={k} className={got.has(k) ? 'on' : ''} />)}</span>
      <span className="mc-cap-n" aria-hidden="true">{nGot}/{weeks.length}</span>
    </div>}
    <div className="row-btns"><button type="button" className="pxbtn slate" data-sel onClick={() => open({ kind: 'save' })}><Icon n="save" s={16} />Back up everything</button></div>
  </section>;
}

// The month as a contact sheet: one film strip per week, sprocket holes top and bottom, a frame
// per day. A day with a photo is exposed (with the camera's orange date imprint); tap it to open.
function ContactSheet({ ph, month, setMonth, open }) {
  const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
  const byDay = new Map(ph.map((p, i) => [p.date, i])), cnt = k => ph.filter(p => p.date.startsWith(k)).length;
  const months = [...new Set(ph.map(p => p.date.slice(0, 7)).concat(D.today.slice(0, 7)))].sort();
  const mv = n => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`); sfx('tick'); };
  const cells = [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, i) => `${month}-${pad2(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  const strips = []; for (let i = 0; i < cells.length; i += 7) strips.push(cells.slice(i, i + 7));
  const name = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return <section className="inst csheet slate" aria-label="Contact sheet">
    <div className="inst-h"><span className="tabl"><span>Contact sheet</span><b>{first.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</b></span>
      <span className="qw-step"><button type="button" className="ib" data-sel aria-label="Previous month" onClick={() => mv(-1)}><Icon n="left" s={18} /></button>
        <button type="button" className="ib" data-sel aria-label="Next month" disabled={month >= D.today.slice(0, 7)} onClick={() => mv(1)}><Icon n="right" s={18} /></button></span></div>
    <div className="chips cs-chips" role="group" aria-label="Months">{months.map(k => <button key={k} type="button" className={'chip' + (k === month ? ' on' : '')} aria-pressed={k === month} onClick={() => { setMonth(k); sfx('tick'); }}>
      {new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString('en-GB', { month: 'short' })}<span className="qb-n">{cnt(k)}</span></button>)}</div>
    <div className="cs-film" role="group" aria-label={`${name}: ${cnt(month)} ${cnt(month) === 1 ? 'photo' : 'photos'}`}>
      <div className="cs-days" aria-hidden="true">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
      {strips.map((w, r) => <div key={r} className="cs-strip">{w.map((k, c) => {
        if (!k) return <span key={'x' + c} className="cs-f blank" aria-hidden="true" />;
        const i = byDay.get(k), d = +k.slice(8);
        return i != null ? <button key={k} type="button" className="cs-f on" data-sel onClick={() => open({ kind: 'viewer', date: k })} aria-label={`Photo, ${fmtDay(k)}. Open`}>
          <Photo p={ph[i]} i={i} /><span className="cs-no" aria-hidden="true">{d}</span><i className="cs-stamp" aria-hidden="true">{camStamp(k)}</i></button>
          : <span key={k} className={'cs-f' + (k > D.today ? ' fut' : '') + (k === D.today ? ' now' : '')} aria-hidden="true"><span className="cs-no">{d}</span></span>;
      })}</div>)}
    </div>
  </section>;
}

// Full-screen viewer (a sheet): swipe or ← →, that day's weight, delete with an armed confirm.
function PhotoViewer({ s, start, act, close }) {
  const ph = sortedPhotos(s), [k, setK] = useState(start), [armed, setArmed] = useState(false), sw = useRef(null);
  let i = ph.findIndex(p => p.date === k); if (i < 0) i = Math.max(0, Math.min(ph.length - 1, ph.findIndex(p => p.date > k)));
  const p = ph[i];
  useEffect(() => { if (!ph.length) close(); }, [ph.length]);
  const go = d => { const j = Math.max(0, Math.min(ph.length - 1, i + d)); if (j !== i) { setK(ph[j].date); setArmed(false); sfx('tick'); } };
  const goR = useRef(go); goR.current = go;
  useEffect(() => { const h = e => { if (e.key === 'ArrowLeft') goR.current(-1); else if (e.key === 'ArrowRight') goR.current(1); }; addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, []);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  if (!p) return null;
  const del = () => {
    if (!armed) { setArmed(true); sfx('toggle'); buzz(10); return; }
    const nx = ph[i + 1] || ph[i - 1]; setArmed(false); act.deletePhoto(p.date); if (nx) setK(nx.date);
  };
  return <div className="pv">
    <div className="pv-stage" onPointerDown={e => { sw.current = e.clientX; }} onPointerUp={e => { if (sw.current == null) return; const dx = e.clientX - sw.current; sw.current = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); }}>
      <Photo p={p} i={i} /><span className="pv-stamp" aria-hidden="true">{camStamp(p.date)}</span>
      <button type="button" className="ib pv-nav l" disabled={i === 0} aria-label="Previous photo" onClick={() => go(-1)}><Icon n="left" s={20} /></button>
      <button type="button" className="ib pv-nav r" disabled={i === ph.length - 1} aria-label="Next photo" onClick={() => go(1)}><Icon n="right" s={20} /></button>
    </div>
    <div className="pv-info" aria-live="polite"><span className="mc-n">Save {pad2(i + 1)} of {pad2(ph.length)}</span><b>{fmtDay(p.date, { weekday: 'long', day: 'numeric', month: 'long' })}</b><em>{lbs(weightOn(s, p.date))}</em></div>
    <div className="row-btns"><button type="button" className={'pxbtn slate danger' + (armed ? ' armed' : '')} onClick={del}><Icon n="trash" s={16} />{armed ? 'Tap again to delete' : 'Delete photo'}</button></div>
  </div>;
}

function Progress({ s, act, open }) {
  const ph = useMemo(() => sortedPhotos(s), [s.bodyIndex]), phR = useRef(ph); phR.current = ph;
  const [aD, setAD] = useState(null), [bD, setBD] = useState(null), [month, setMonth] = useState(D.today.slice(0, 7));
  const fi = (d, def) => { const i = d ? ph.findIndex(p => p.date === d) : -1; return i < 0 ? def : i; };
  const ai = fi(aD, 0), bi = fi(bD, ph.length - 1);
  const [wipe, setWipe] = useState(50), wipeR = useRef(50), tw = useRef(0); wipeR.current = wipe;
  const tweenWipe = to => { cancelAnimationFrame(tw.current); if (RT.reduced()) { setWipe(to); return; } const from = wipeR.current, t0 = performance.now();
    const f = now => { const u = Math.min(1, (now - t0) / 260), e = 1 - Math.pow(1 - u, 3); setWipe(Math.round((from + (to - from) * e) * 10) / 10); if (u < 1) tw.current = requestAnimationFrame(f); }; tw.current = requestAnimationFrame(f); };
  const [held, setHeld] = useState(0), [kspd, setKspd] = useState(0), [play, setPlay] = useState(false), [jogOn, setJogOn] = useState(false), jogT = useRef(0);
  const sp = held || kspd || (play ? 1 : 0), live = !!sp, saved = useRef(null);
  const stepTo = (d, wrapIt) => { const P2 = phR.current, n = P2.length; if (n < 2) return false; const cur = fi(bD, n - 1); let j = cur + d; if (wrapIt) j = (j + n) % n; else j = Math.max(0, Math.min(n - 1, j)); if (j === cur) return false; setBD(P2[j].date); return true; };
  const stepR = useRef(stepTo); stepR.current = stepTo;
  const jog = d => { const moved = stepR.current(d, false); setJogOn(true); clearTimeout(jogT.current); jogT.current = setTimeout(() => setJogOn(false), 1200); return moved; };
  useEffect(() => { if (live) { saved.current = wipeR.current; tweenWipe(0); } else if (saved.current != null) { tweenWipe(saved.current); saved.current = null; } }, [live]);
  useEffect(() => { if (!sp || ph.length < 2) return; const t = setInterval(() => stepR.current(Math.sign(sp), true), 400 / Math.abs(sp)); return () => clearInterval(t); }, [sp, ph.length]);
  useEffect(() => () => { cancelAnimationFrame(tw.current); clearTimeout(jogT.current); }, []);
  const osd = sp ? (sp > 0 ? (sp === 1 ? '▶ PLAY' : `▶▶ ×${sp}`) : (sp === -1 ? '◀ REV' : `◀◀ ×${-sp}`)) : jogOn ? 'JOG' : null;
  const pickB = i => { setBD(ph[i].date); setPlay(false); setKspd(0); sfx('confirm'); buzz(6); };
  const pickA = i => { setAD(ph[i].date); sfx('toggle'); buzz(6); };
  return <div className="ppage">
    <div className="p-col p-l">
      <CompareWindow s={s} ph={ph} ai={ai} bi={bi} wipe={wipe} setWipe={setWipe} tweenWipe={tweenWipe} osd={osd} open={open} />
      {ph.length > 1 && <JogShuttle n={ph.length} i={bi} step={jog} held={held} setHeld={setHeld} play={play} setPlay={setPlay} kspd={kspd} setKspd={setKspd} sp={sp} date={ph[bi].date} />}
    </div>
    <div className="p-col p-r">
      <MemoryCard s={s} ph={ph} ai={ai} bi={bi} pickA={pickA} pickB={pickB} onSaved={d => { setBD(d); setPlay(false); setKspd(0); }} open={open} />
      <ContactSheet ph={ph} month={month} setMonth={setMonth} open={open} />
    </div>
  </div>;
}

// ── SETTINGS: options ──
function VoiceLine({ say }) {
  const [text, setText] = useState(window.RetroVoice.getText()), [rec, setRec] = useState(null), [level, setLevel] = useState(0), [busy, setBusy] = useState(null), [err, setErr] = useState('');
  const [preview, setPreview] = useState(null);
  useEffect(() => { window.RetroVoice.load().then(setRec); }, []);
  const typed = useType(preview || '');
  const start = async () => {
    setErr(''); const ac = RT.audio(true);
    try {
      setBusy('rec'); sfx('confirm');
      const r = await window.RetroVoice.record({ ac, onLevel: setLevel });
      VoiceLine.stop = r.stop;
      const blob = await r.done; setBusy('crunch'); setLevel(0);
      const v = await window.RetroVoice.processBlob(blob, ac);
      await window.RetroVoice.save(v, text); setRec(v); RT.emit('voice', v); setBusy(null); sfx('save'); say('Voice saved on this device');
    } catch (e) { setBusy(null); setLevel(0); setErr(e && e.name === 'NotAllowedError' ? 'Microphone blocked. Allow it in the browser and try again.' : (e && e.message) || 'Recording failed'); sfx('error'); }
  };
  // A recording picked as a file (a phone video, MP3, M4A, WAV): only its sound is used, and it
  // is crunched and stored on this device the same way as a mic recording.
  const pickFile = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    setErr(''); const ac = RT.audio(true);
    try {
      setBusy('crunch'); sfx('confirm');
      const v = await window.RetroVoice.processBlob(f, ac);
      await window.RetroVoice.save(v, text); setRec(v); RT.emit('voice', v); setBusy(null); sfx('save'); say('Voice saved on this device');
    } catch (x) {
      // Name the real reason: most often this browser can't decode that container (e.g. .mov outside Safari/Chrome).
      const ext = ((f.name.match(/\.([a-z0-9]+)$/i) || [])[1] || 'this').toLowerCase();
      setBusy(null); setErr(x && /Nothing heard/.test(x.message || '') ? 'No speech found in that file.' : x && (x.name === 'EncodingError' || /decod/i.test(x.message || '')) ? `This browser can't open .${ext} files. Try Chrome, or save it as an MP3 or M4A.` : `Couldn't read that file (${(x && (x.message || x.name)) || 'unknown error'}).`); sfx('error');
    }
  };
  const play = () => {
    const ac = RT.prefs().sound ? RT.audio(true) : null, p = window.RetroVoice.plan(text, rec);
    if (ac) window.RetroVoice.schedule(ac, ac.currentTime + 0.05, p);
    setPreview(null); setTimeout(() => setPreview(text), 0);
  };
  // Deleting this browser's own recording falls back to the built-in line (if there is one).
  const del = async () => { await window.RetroVoice.remove(); const v = await window.RetroVoice.load(); setRec(v); RT.emit('voice', v); sfx('back'); say(v ? 'Recording deleted · back to the built-in line' : 'Voice deleted'); };
  const secure = window.isSecureContext;
  return <div className="opt-block">
    <Field label="What he says"><input value={text} maxLength={80} onChange={e => { setText(e.target.value); window.RetroVoice.setText(e.target.value); }} onBlur={() => RT.emit('voice-text', text)} /></Field>
    <p className="opt-note">{rec ? rec.builtIn ? `Built-in: from your Ish pack · ${rec.dur.toFixed(1)} s · PS2 crunch · on this device only` : `Your voice · ${rec.dur.toFixed(1)} s · PS2 crunch · stored on this device only` : 'No recording yet: he says it with text blips. Record, or choose a video or audio file.'}</p>
    {rec && text === window.RetroVoice.DEFAULT_TEXT && <p className="opt-note">Type your words in "What he says" so the caption matches your recording.</p>}
    {busy === 'rec' && <div className="meter" aria-hidden="true"><i style={{ '--v': level }} /></div>}
    <div className="row-btns">
      {busy === 'rec' ? <span className="glow"><button type="button" className="pxbtn slate hot" onClick={() => VoiceLine.stop && VoiceLine.stop()}><Icon n="stop" s={16} />Stop</button></span>
        : <span className="glow"><button type="button" className="pxbtn slate hot" data-sel disabled={!!busy || !secure} onClick={start}><Icon n="mic" s={16} />{rec && !rec.builtIn ? 'Re-record' : 'Record'}</button></span>}
      {busy !== 'rec' && <label className="pxbtn slate file" data-sel aria-disabled={!!busy || undefined}><Icon n="load" s={16} />Choose file<input type="file" accept="audio/*,video/*,.mov,.mp4,.m4a,.mp3,.wav" disabled={!!busy} onChange={pickFile} /></label>}
      <button type="button" className="pxbtn slate" data-sel disabled={!!busy} onClick={play}><Icon n="play" s={14} />Play</button>
      {rec && !rec.builtIn && <button type="button" className="pxbtn slate danger" data-sel disabled={!!busy} onClick={del}><Icon n="trash" s={16} />Delete</button>}
    </div>
    {busy === 'crunch' && <p className="opt-note">Crunching to PS2 sound chip…</p>}
    {!secure && <p className="opt-note warn">Recording needs https or localhost.</p>}
    {err && <p className="opt-note warn" role="alert">{err}</p>}
    {preview && <Dialogue name="ISH" more={typed.length === preview.length}>{typed}</Dialogue>}
  </div>;
}
function Settings({ s, act, open, go, prefs, say }) {
  const set = (k, v) => RT.setPref(k, v);
  return <div className="cols opts">
    <div className="col">
      <Section title="Sound">
        <ul className="optlist">
          <li><span>Sound</span><OnOff on={prefs.sound} set={v => BR().setSound(v)} label="Sound" /></li>
          <li><span>Music</span><Seg value={prefs.music} set={v => set('music', v)} label="Music volume" /></li>
          <li><span>Effects</span><Seg value={prefs.sfx} set={v => set('sfx', v)} label="Effects volume" /></li>
          <li><span>Vibration</span><OnOff on={prefs.vibration} set={v => set('vibration', v)} label="Vibration" /></li>
          <li><span>Tilt water with phone<em className="opt-n">This device only. The water stays level as you tilt.</em></span><OnOff on={!!prefs.tilt} set={v => {
            const P = window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission;
            if (v && P) DeviceOrientationEvent.requestPermission().then(r => set('tilt', r === 'granted')).catch(() => set('tilt', false)); else set('tilt', v);
          }} label="Tilt water with phone" /></li>
        </ul>
      </Section>
      <Section title="Intro">
        <ul className="optlist">
          <li><span>Replay intro</span><button type="button" className="pxbtn slate" data-sel onClick={() => { go('home'); setTimeout(() => RT.intro && RT.intro.replay(), 60); }}><Icon n="replay" s={16} />Play</button></li>
        </ul>
        <div className="sub-h">Last intro on this device</div>
        <IntroReport say={say} />
        <div className="sub-h">Voice line</div>
        <VoiceLine say={say} />
      </Section>
      <Section title="Ish">
        <IshPack say={say} />
      </Section>
    </div>
    <div className="col">
      <Section title="Data">
        <ul className="optlist">
          <li><span>Save data<em>{s.lastBackup ? `Last save ${fmtDay(s.lastBackup)}` : 'Never saved'}</em></span><span className="glow"><button type="button" className="pxbtn slate hot" data-sel onClick={() => open({ kind: 'save' })}><Icon n="save" s={16} />Save</button></span></li>
          <li><span>Load data</span><button type="button" className="pxbtn slate" data-sel onClick={() => open({ kind: 'load' })}><Icon n="load" s={16} />Load</button></li>
          <li><span>Account &amp; sync<em>{s.account.label}{s.account.email ? ` · ${s.account.email}` : ''}</em></span><button type="button" className="pxbtn slate" data-sel onClick={() => open({ kind: 'account' })}><Icon n="user" s={16} />Open</button></li>
          <li><span>Food AI<em>{s.apiKey ? 'Connected' : 'Not connected'}</em></span><button type="button" className="pxbtn slate" data-sel onClick={() => open({ kind: 'ai' })}><Icon n="key" s={16} />{s.apiKey ? 'Change' : 'Connect'}</button></li>
        </ul>
      </Section>
      <Section title="Look">
        <ul className="optlist">
          <li><span>Theme<em>Retro</em></span><span className="glow"><a className="pxbtn slate hot" href="#themes" data-sel onClick={() => sfx('confirm')}><Icon n="palette" s={16} />Change</a></span></li>
        </ul>
      </Section>
    </div>
  </div>;
}

// Ish: Ali's character pack (card, face, mouths, voice), imported on this device from a file made
// on his Mac (mockups/retro/dev/ishpack.cjs). Kept on this device only (boot.js); without it, no character.
// How this device played the last intro: intro.js saves it (numbers only, this device only, never
// synced). Ali screenshots or copies it so the phone's real frame rate and waits can be fixed.
const PERF_KEY = 'dailyos-retro:perf';
const readRuns = () => { try { const a = JSON.parse(localStorage.getItem(PERF_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
const secs = ms => ms == null ? '–' : (ms / 1000).toFixed(2) + ' s';
function reportLines(r) {
  const L = [];
  L.push(`Smoothness: ${r.fps} fps typical · slowest frame ${r.worst} ms · ${r.slow} of ${r.frames} frames slow`);
  L.push(r.freezeCount ? `Freezes over 0.1 s: ${r.freezeCount} · ` + r.freezes.map(f => `${secs(f.ms)} at ${f.near} (beat ${f.beat})`).join(' · ') : 'Freezes over 0.1 s: none');
  L.push(`Wait before he moved: ${secs(r.waitMs)}${r.skipped ? ' · skipped before the end' : ''}`);
  const b = r.boot;
  if (b && b.ready != null) L.push(`Startup: Retro ready ${secs(b.at + b.ready)} after the app opened · pack ${secs(b.pack - (b.css || 0))} · scripts ${secs(b.scripts - b.pack)} · pages ${secs(b.ui - b.scripts)}${b.uiCached ? ' (cached)' : ' (compiled)'}`);
  if (r.bake) L.push(`Face: ${secs(r.bake.ms)}${r.bake.cached ? ' (cached)' : ' (baked)'}`);
  const c = r.clock || {};
  L.push(`Clock: ${c.mode === 'audio' ? 'music' : c.mode === 'perf' ? 'silent' : c.mode} · audio steps ≤ ${c.stepMs} ms${c.latencyMs != null ? ` · output delay ${c.latencyMs} ms` : ''}${c.stalls ? ` · fell back to silent (${c.why})` : ''}`);
  L.push(`${r.screen} · ${new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
  return L;
}
function IntroReport({ say }) {
  const [runs, setRuns] = useState(readRuns);
  useEffect(() => RT.on('perf', () => setRuns(readRuns())), []);
  const r = runs[0];
  if (!r) return <p className="opt-note">No intro yet. Play it, then come back here to see how this device ran it.</p>;
  const lines = reportLines(r);
  const copy = () => {
    const text = 'DailyOS Retro · intro report\n' + runs.map((x, i) => (i ? '\nEarlier run:\n' : '') + reportLines(x).join('\n')).join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => say('Report copied'), () => say('Copy didn’t work: take a screenshot'));
  };
  return <div className="opt-block">
    <ul className="opt-report">{lines.map((t, i) => <li key={i}>{t}</li>)}</ul>
    <div className="row-btns"><button type="button" className="pxbtn slate" data-sel onClick={copy}><Icon n="save" s={16} />Copy report</button></div>
  </div>;
}

function IshPack({ say }) {
  const [info, setInfo] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [armed, setArmed] = useState(false);
  useEffect(() => { BR().pack.packInfo().then(setInfo); }, []);
  const restart = () => { try { sessionStorage.setItem('dailyos-retro:intro', '1'); } catch (x) { /* private mode */ } setTimeout(() => location.reload(), 700); };
  const pick = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy(true); setErr('');
    try { await BR().pack.importPack(f); sfx('save'); say('Ish imported · starting him up'); restart(); }
    catch (x) { setBusy(false); setErr(x.message || 'Couldn’t import that file.'); sfx('error'); }
  };
  const del = async () => { if (!armed) { setArmed(true); sfx('error'); return; } setBusy(true); await BR().pack.removePack(); say('Ish removed from this device'); setTimeout(() => location.reload(), 700); };
  const parts = info ? [info.face && 'face', info.mouths && 'mouth shapes', info.voice && 'voice line'].filter(Boolean) : [];
  return <div className="opt-block">
    <p className="opt-note">{!info ? 'Checking…' : info.imported ? `On this device${info.importedAt ? ' since ' + fmtDay(D.dk(new Date(info.importedAt))) : ''}: character card${parts.length ? ', ' + parts.join(', ') : ''}. Never synced or backed up.` : 'Not on this device. Make the pack on your Mac, AirDrop it here, then import it.'}</p>
    <div className="row-btns">
      <span className="glow"><label className="pxbtn slate hot file" data-sel aria-disabled={busy || undefined}><Icon n="load" s={16} />{info && info.imported ? 'Replace' : 'Import'}<input type="file" accept="application/json,.json" disabled={busy} onChange={pick} /></label></span>
      {info && info.imported && <button type="button" className="pxbtn slate danger" data-sel disabled={busy} onClick={del} onBlur={() => setArmed(false)}><Icon n="trash" s={16} />{armed ? 'Tap again to remove' : 'Remove'}</button>}
    </div>
    {busy && <p className="opt-note">{armed ? 'Removing…' : 'Importing…'}</p>}
    {err && <p className="opt-note warn" role="alert">{err}</p>}
  </div>;
}

// ── THEMES: select ──
function Themes({ go, say }) {
  const CATALOG = BR().themes.map(t => [t.id, t.label, t.motion, t.swatch, t.rich]); // the app's themes
  const [sel, setSel] = useState(() => Math.max(0, CATALOG.findIndex(c => c[0] === 'retro')));
  const t = CATALOG[sel];
  const pick = () => {
    if (t[0] === 'retro') { sfx('confirm'); go('home'); setTimeout(() => RT.intro && RT.intro.replay(), 60); }
    else { sfx('confirm'); BR().setTheme(t[0]); } // the app saves it and reloads into that theme
  };
  return <div className="themes">
    <div className="th-preview slate" aria-live="polite">
      <div className="th-sw big" aria-hidden="true">{t[3].map((c, i) => <i key={i} style={{ background: c }} />)}</div>
      <div className="th-info"><b>{t[1]}</b><span className="dim">{t[2]}{t[4] ? ' · Rich theme' : ''}{t[0] === 'retro' ? ' · Current' : ''}</span>
        <span className="glow"><button type="button" className="pxbtn slate hot" data-sel onClick={pick}>{t[0] === 'retro' ? 'Replay intro' : 'Select'}</button></span></div>
    </div>
    <ul className="th-grid" role="listbox" aria-label="Themes">{CATALOG.map((c, i) => <li key={c[0]}>
      <button type="button" role="option" aria-selected={i === sel} className={'th slate' + (i === sel ? ' on' : '')} data-sel onClick={() => { if (i === sel) pick(); else { setSel(i); sfx('tick'); } }}>
        <span className="th-sw" aria-hidden="true">{c[3].map((x, j) => <i key={j} style={{ background: x }} />)}</span><span className="th-n">{c[1]}</span>
      </button></li>)}</ul>
  </div>;
}

// ── sheets ──
function SaveCard({ s, onDone }) {
  const [st, setSt] = useState('idle'), [k, setK] = useState(0);
  const run = () => {
    BR().backup.download(); // the app's backup: data and photos (downloadBackup)
    setSt('saving'); sfx('confirm'); let i = 0;
    const t = setInterval(() => { i++; setK(i); sfx('tick'); if (i >= 8) { clearInterval(t); setSt('done'); onDone(); } }, reducedNow() ? 40 : 150);
  };
  return <div className="mc">
    <div className="mc-card" aria-hidden="true"><span>MEMORY CARD</span><b>8MB</b><i /></div>
    <div className="mc-info"><b>DailyOS · Slot 1</b><span className="dim">Everything: habits, meals, stack, weight and body photos. API keys stay out.</span>
      <div className="mc-blocks" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} className={i < k ? 'on' : ''} />)}</div>
      <p role="status" className={st === 'done' ? 'ok' : ''}>{st === 'idle' ? 'Ready to save.' : st === 'saving' ? 'Saving… Do not close the app.' : 'Save complete.'}</p>
      {st === 'idle' && <span className="glow"><button type="button" className="pxbtn slate hot" onClick={run}><Icon n="save" s={16} />Save</button></span>}
    </div>
  </div>;
}
function LoadCard({ onLoad }) {
  const [msg, setMsg] = useState('Choose a DailyOS backup file.');
  return <div className="mc">
    <div className="mc-card" aria-hidden="true"><span>MEMORY CARD</span><b>8MB</b><i /></div>
    <div className="mc-info"><b>Load data</b><span className="dim">Restores a backup. It replaces what is on this device.</span>
      <span className="glow"><label className="pxbtn slate hot file"><Icon n="load" s={16} />Choose file<input type="file" accept="application/json,.json" onChange={async e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        setMsg('Loading…'); sfx('confirm'); onLoad(f); // the app's importBackup checks the file and says how it went
      }} /></label></span>
      <p role="status">{msg}</p>
    </div>
  </div>;
}
function PhotoSource({ onAdd }) {
  const pick = e => { const f = e.target.files[0]; e.target.value = ''; if (f) onAdd(f); };
  return <div className="form">
    <span className="glow cta-w"><label className="cta slate file"><Icon n="camera" />Take photo<input type="file" accept="image/*" capture="environment" onChange={pick} /></label></span>
    <span className="glow cta-w"><label className="cta slate file"><Icon n="image" />Choose from library<input type="file" accept="image/*" onChange={pick} /></label></span>
    <p className="note">Saved full size on this device and synced to your account.</p>
  </div>;
}
function WeightSheet({ s, onSave }) {
  const last = s.bwLog[s.bwLog.length - 1];
  const [w, setW] = useState(last ? String(last.weight) : '');
  return <form className="form" onSubmit={e => { e.preventDefault(); const v = parseFloat(w); if (!(v > 50 && v < 700)) return sfx('error'); onSave(Math.round(v * 10) / 10); }}>
    <Field label="Body weight (lb)"><input inputMode="decimal" value={w} onChange={e => setW(e.target.value)} /></Field>
    <div className="row-btns"><span className="glow"><button type="submit" className="pxbtn slate hot">Log</button></span></div>
  </form>;
}

// ── APP ── rendered by index.html's RetroHost; `bridge` = the app's real state and rules.
function App({ bridge }) {
  const s = bridge.s;
  const [route, setRoute] = useState(routeOf), [fxQ, setFxQ] = useState([]), [toast, setToast] = useState(null), [sheet, setSheet] = useState(null), [prefs, setPrefs] = useState(RT.prefs());
  const S = useRef(s); S.current = s;
  const sc = useRef(), inner = useRef(), li = useRef();
  useEffect(() => RT.on('prefs', p => setPrefs({ ...p })), []);
  useEffect(() => { const f = () => setRoute(routeOf()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useLayoutEffect(() => { if (sc.current) sc.current.scrollTop = 0; }, [route]);
  useEffect(() => { const t = setInterval(() => { if (!window.__retro || window.__retro.state === 'done') { window.__pagesReady = true; clearInterval(t); } }, 100); return () => clearInterval(t); }, []);
  useFocusLight(sc, inner, li, route);
  const go = r => { if (location.hash.slice(1) !== r) location.hash = r; };
  const land = (r, q) => { // go there and point at it: scroll it to the middle, focus it, a 600 ms ring
    go(r); let n = 0;
    const find = () => { const el = document.querySelector(q); if (!el) { if (n++ < 40) setTimeout(find, 50); return; }
      el.scrollIntoView({ block: 'center', behavior: RT.reduced() ? 'auto' : 'smooth' });
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true });
      el.classList.remove('land'); void el.offsetWidth; el.classList.add('land'); clearTimeout(el._land); el._land = setTimeout(() => el.classList.remove('land'), RT.reduced() ? 1000 : 700); };
    setTimeout(find, 80);
  };
  const opener = useRef(null);
  const NATIVE = { coach: 'food', account: 'account', ai: 'apikey' }; // the app's own sheets, over Retro
  const open = x => { if (NATIVE[x.kind]) { sfx('confirm'); bridge.open(NATIVE[x.kind], x.day); return; } opener.current = document.activeElement; setSheet(x); sfx('confirm'); };
  const close = () => { setSheet(null); const el = opener.current; opener.current = null; setTimeout(() => { if (el && el.isConnected && !document.querySelector('.sheet')) el.focus({ preventScroll: true }); }, 0); }; // focus goes back where it was
  const say = (text, undo) => setToast({ text, undo, id: Date.now() });
  const fx = f => setFxQ(q => [...q, { ...f, id: uid('f') }]);
  const up = (k, f) => bridge.up(k, f);
  const strip = ({ dayOnly, ...h }) => h; // a view-only flag: never stored
  const react = kind => { if (RT.card && route === 'home') RT.card.react(kind); else RT.pendingReact = kind; };
  // XP is the app's, earned from the data itself (dailyos-xp.js): these only play the banners.
  const award = (n, f) => { if (n > 0 && f) fx(f); };
  const lv0 = useRef(lvOf(s.xp));
  useEffect(() => { const lv = lvOf(s.xp); if (lv > lv0.current) { fx({ kind: 'level', title: 'Level up', sub: `LV ${lv}`, ms: 1800 }); react('level'); } lv0.current = lv; }, [s.xp]);
  const T = D.today;
  const act = {
    setEnergy: n => {
      if (n === ((S.current.energy || {})[T] || 0)) return;
      up('energy', e => { const o = { ...e }; if (n) o[T] = n; else delete o[T]; return o; });
      if (n) { sfx('rev', n); buzz(n === 5 ? [12, 30, 12, 30, 12] : 10); } else sfx('back');
    },
    // Tap bottle i → fill to i + 1; tap the last full one → pour it out (the UFC bottle's rules).
    setWater: n => {
      const wT = D.waterTarget, c = D.waterCount(S.current.water, T); n = Math.max(0, Math.min(wT, n)); if (n === c) return;
      up('water', w => ({ ...w, date: T, count: n, days: { ...(w.days || {}), [T]: n } }));
      if (n > c) {
        sfx('pour'); sfx('splash', 0, .43); buzz(10); award(5 * (n - c));
        if (n >= wT) { sfx('clink', 0, .64); setTimeout(() => buzz([20, 40, 20]), 640); setTimeout(() => react('water'), 760); }
      } else { sfx('drain'); buzz(8); award(-5 * (c - n)); }
    },
    water: d => {
      const c = D.waterCount(S.current.water, T), n = Math.max(0, Math.min(20, c + d)); if (n === c) return sfx('error');
      up('water', w => ({ ...w, date: T, count: n, days: { ...(w.days || {}), [T]: n } })); sfx(d > 0 ? 'water' : 'back'); buzz(10); award(d > 0 ? 5 : -5);
    },
    // Prayer: XP without fanfare; the softest bell and a calm nod from the card.
    togglePrayer: n => { const on = !(S.current.prayerChecked[T] || {})[n]; up('prayerChecked', p => ({ ...p, [T]: { ...(p[T] || {}), [n]: on } })); if (on) { award(30); sfx('prayer'); buzz(6); react('prayer'); } else { award(-30); sfx('back'); buzz(4); } },
    // quiet: the caller plays its own feedback (the dog tags stamp), so no banner per quest.
    toggleHabit: (k, h, quiet) => {
      const on = !(S.current.habitChecked[k] || {})[h.id], xp = h.important ? 30 : 20;
      const next = { ...(S.current.habitChecked[k] || {}), [h.id]: on };
      up('habitChecked', c => ({ ...c, [k]: next }));
      if (!on) { award(-xp); if (!quiet) sfx('back'); return; }
      const all = habitsForDay(S.current, k).every(x => x.id === h.id || next[x.id]);
      award(xp, quiet ? null : { kind: 'quest', title: 'Quest cleared', name: h.name, xp }); react(all ? 'questAll' : 'quest');
      if (all) fx({ kind: 'sweep', title: 'Stage clear', name: 'Every quest done', ms: 1700 });
    },
    // Arrange moves this day's recurring quests; this day's own quests keep their places.
    reorderHabits: (a, k) => { let j = 0; const next = habitsForDay(S.current, k).map(h => h.dayOnly ? h : a[j++]).filter(Boolean).map(strip); bridge.habit.reorder(next, k); },
    // Times and scopes follow the app's HabitSection: a recurring quest's time changes this day only
    // unless "Apply time to all days" is on; a new quest is every day from this day, or this day only.
    saveHabit: (h, scope, k, t = {}) => {
      const ex = habitsForDay(S.current, k).find(x => x.id === h.id);
      bridge.habit.save(ex ? strip(ex) : null, { name: h.name, emoji: h.emoji, scope: ex ? ex.scope || (ex.dayOnly ? 'day' : 'everyday') : scope === 'day' ? 'day' : 'everyday', start: t.start || '', end: t.end || '', important: !!h.important, allDays: !!t.allDays }, k);
      close(); sfx('save'); say('Quest saved');
    },
    // allDays: gone from this day on (its past stays, with its XP); else skipped on this day only.
    deleteHabit: (h, k, allDays) => {
      const r = bridge.raw(), prev = { habits: r.habits, planner: r.planner, habitChecked: r.habitChecked };
      bridge.habit.remove(h.id, k, !!allDays);
      close(); sfx('back'); say(h.dayOnly || allDays ? `Deleted ${h.name}` : `${h.name} skipped ${k === T ? 'today' : fmtDay(k)}`, () => bridge.restore(prev));
    },
    toggleUrgent: (u, k) => {
      const on = !urgentDone(u, k);
      bridge.urgent.toggle(u.id, k); // the app's completedDates { day: true }
      if (on) award(25, { kind: 'quest', title: 'Urgent cleared', name: u.text, xp: 25 }); else sfx('back');
    },
    addUrgent: u => { bridge.urgent.add(u.text, u.scope, u.startDate || T); close(); sfx('save'); },
    deleteUrgent: u => { const prev = S.current.urgent; up('urgent', a => a.filter(x => x.id !== u.id)); sfx('back'); say('Urgent quest deleted', () => up('urgent', () => prev)); },
    toggleSupp: (x, quiet) => { const on = !(S.current.suppChecked[T] || {})[x.id]; up('suppChecked', c => ({ ...c, [T]: { ...(c[T] || {}), [x.id]: on } })); if (quiet) { award(on ? 10 : -10); return; } if (on) { award(10); sfx('confirm'); buzz(8); } else { award(-10); sfx('back'); } },
    arrangeSupps: a => up('supps', () => a), // the Stack case's Arrange: a whole new order (and AM/PM) at once
    reorderSupps: (time, a) => up('supps', all => time === 'morning' ? [...a, ...all.filter(x => x.time !== 'morning')] : [...all.filter(x => x.time !== 'evening'), ...a]),
    saveSupp: x => { up('supps', a => a.some(y => y.id === x.id) ? a.map(y => y.id === x.id ? x : y) : [...a, x]); close(); sfx('save'); say('Inventory updated'); },
    deleteSupp: x => { const prev = S.current.supps; up('supps', a => a.filter(y => y.id !== x.id)); close(); sfx('back'); say(`Deleted ${x.name}`, () => up('supps', () => prev)); },
    setSplit: (k, c, quiet) => { bridge.split(k, c); if (!quiet) sfx('confirm'); }, // the app's day override { type, split index }
    toggleAttend: k => { const on = !S.current.attend[k]; bridge.attend.toggle(k); if (on) { award(40, { kind: 'quest', title: 'Workout logged', name: dayInfo(S.current, k).split, xp: 40 }); if (k === T) react('mission'); } else { award(-40); sfx('back'); } },
    addMeal: (k, m, quiet) => { bridge.meals.add(k, m); if (!quiet) sfx('confirm'); say(`Logged ${m.name}`); },
    react: kind => react(kind),
    deleteMeal: (k, id) => { const prev = (bridge.raw().meals || {})[k] || []; bridge.meals.remove(k, id); sfx('back'); say('Meal deleted', () => bridge.restore({ meals: { ...bridge.raw().meals, [k]: prev } })); },
    serving: (k, id, d) => { const m = (S.current.meals[k] || []).find(x => x.id === id); if (!m) return; bridge.meals.serving(k, id, Math.max(.5, Math.min(4, (m.servings || 1) + d))); sfx('tick'); },
    toggleFav: m => { const has = S.current.favorites.some(f => f.name === m.name); bridge.meals.toggleFav(m); sfx(has ? 'back' : 'confirm'); },
    logWeight: w => { bridge.weight(w); close(); sfx('save'); say(`Logged ${w} lb`); },
    // Body photos: the app's store (full size on this device, synced to the account).
    addPhoto: async file => { try { await bridge.photos.add(file); close(); say('Today’s photo saved'); } catch (e) { sfx('error'); say(e.message || 'Couldn’t save that photo'); } }, // the card plays its own save
    deletePhoto: async k => { try { await bridge.photos.remove(k); sfx('back'); say('Photo deleted'); } catch (e) { sfx('error'); say('Couldn’t delete that photo'); } },
    load: f => bridge.backup.import(f),
  };
  const xi = D.xpOf(s.xp), lv = xi.level, [title, alias] = ROUTES[route];
  const page = { home: <Home s={s} act={act} go={go} land={land} prefs={prefs} open={open} />, health: <Health s={s} act={act} open={open} />, habits: <Habits s={s} act={act} open={open} />, stack: <Stack s={s} act={act} open={open} />, progress: <Progress s={s} act={act} open={open} />, settings: <Settings s={s} act={act} open={open} go={go} prefs={prefs} say={say} />, themes: <Themes go={go} say={say} /> }[route];
  const sheets = sheet && {
    weight: ['Log weight', <WeightSheet s={s} onSave={act.logWeight} />],
    habit: [sheet.h ? 'Edit quest' : 'New quest', <HabitEditor h={sheet.h} day={sheet.day} slot={sheet.h ? slotOf(s, sheet.h, sheet.day) : null} onSave={(h, sc2, t) => act.saveHabit(h, sc2, sheet.day, t)} onDelete={h => act.deleteHabit(h, sheet.day)} />],
    urgent: ['Urgent quest', <UrgentEditor day={sheet.day} onSave={act.addUrgent} />],
    supp: [sheet.x ? 'Edit item' : 'New item', <SuppEditor x={sheet.x} time={sheet.time} onSave={act.saveSupp} onDelete={act.deleteSupp} />],
    photo: ['Save today’s photo', <PhotoSource onAdd={act.addPhoto} />],
    viewer: ['Photo', <PhotoViewer s={s} start={sheet.date} act={act} close={close} />, 'sheet-view'],
    save: ['Save data', <SaveCard s={s} onDone={() => fx({ kind: 'save', title: 'Save complete', name: 'Memory card · Slot 1', ms: 1300 })} />],
    load: ['Load data', <LoadCard onLoad={act.load} />],
    refuel: ['Refuel', <RefuelSheet s={s} onHealth={() => { close(); go('health'); }} onPick={f => { close(); sfx('pump'); buzz(16); act.addMeal(T, { ...f, id: uid('m'), servings: 1 }, true); setTimeout(() => react('fuel'), 500); }} />],
    moves: ['Move list', <MoveList onPick={id => { close(); setTimeout(() => RT.card && RT.card.play(id), 180); }} />],
  }[sheet.kind];
  return <>
    <SvgDefs />
    <div className="app-scroll" ref={sc}>
      <div className="scroll-in" ref={inner}>
        <div className="light" ref={li} aria-hidden="true"><i /><i /><i /><i /></div>
        <header className="topbar">
          {route === 'home' ? <div className="tb-l"><b>{fmtDay(T, { weekday: 'short' })}</b><span>{fmtDay(T, { day: 'numeric', month: 'short' })}</span></div>
            : <div className="tb-l"><h1>{title}</h1><span>{alias}</span></div>}
          <div className="tb-lv" role="img" aria-label={`Level ${lv}, ${s.xp} XP`}><span>LV</span><b>{lv}</b><span className="xp"><i style={{ '--v': xi.current / xi.required }} /></span><span className="xp-n">{s.xp.toLocaleString()} XP</span></div>
          <button type="button" className={'chip-sync slate' + (s.account.signedIn ? ' on' : '')} data-sel onClick={() => open({ kind: 'account' })}><Icon n="sync" s={16} /><span>{s.account.label}</span></button>
          <a className="gear slate" href="#settings" aria-label="Options" aria-current={route === 'settings' ? 'page' : undefined} data-sel onClick={() => sfx('confirm')}><Icon n="gear" /></a>
        </header>
        <div className={'page p-' + route} key={route}>{page}</div>
      </div>
    </div>
    <nav className="nav" aria-label="Pages">{NAV.map(([id, l]) => <a key={id} href={'#' + id} aria-current={route === id ? 'page' : undefined} onClick={() => sfx(route === id ? 'tick' : 'confirm')}><Icon n={id} />{l}</a>)}</nav>
    {sheets && <Sheet title={sheets[0]} cls={sheets[2]} onClose={close}>{sheets[1]}</Sheet>}
    {fxQ[0] && <Banner key={fxQ[0].id} fx={fxQ[0]} onDone={() => setFxQ(q => q.slice(1))} />}
    {toast && <Toast key={toast.id} t={toast} onClose={() => setToast(null)} />}
  </>;
}
window.RetroUI = { App };
