/* Sandglass – visual sand timer. Offline, no ads, no data collection. */
(function () {
  'use strict';

  // ---------- Config ----------
  const FREE_PRESETS = [1, 2, 5, 10];
  const PRO_PRESETS = [15, 20, 30, 45, 60];
  const ROUTINES = [
    { icon: '🪥', label: 'Teeth', min: 2, free: true, done: 'Sparkly clean teeth!' },
    { icon: '🧸', label: 'Tidy up', min: 10, done: 'Everything’s tidy. Lovely!' },
    { icon: '📚', label: 'Homework', min: 20, done: 'Time for a little break.' },
    { icon: '📖', label: 'Reading', min: 15, done: 'What a nice story time.' },
    { icon: '👟', label: 'Get ready', min: 5, done: 'Ready to go!' },
    { icon: '📺', label: 'Screen time', min: 30, done: 'Screen time is finished.' },
    { icon: '🛁', label: 'Bath', min: 15, done: 'All clean and cosy.' },
    { icon: '🌙', label: 'Bedtime', min: 10, done: 'Sweet dreams.' },
  ];
  const THEMES = [
    { id: 'sand', name: 'Peach sand', color: '#f7c98b', free: true },
    { id: 'ocean', name: 'Sky', color: '#9fd3f5' },
    { id: 'berry', name: 'Strawberry', color: '#ffb6d3' },
    { id: 'forest', name: 'Mint', color: '#addfa6' },
    { id: 'night', name: 'Night sky', color: '#2c3161' },
    { id: 'rainbow', name: 'Rainbow', color: 'conic-gradient(#ffb3b3,#fff0a6,#b8ecc4,#b3d7ff,#d9c4ff,#ffb3b3)' },
  ];
  const SOUNDS = [
    { id: 'chime', label: 'Music box', free: true },
    { id: 'bells', label: 'Little bells' },
    { id: 'marimba', label: 'Marimba' },
    { id: 'gong', label: 'Soft hum' },
    { id: 'birds', label: 'Birdsong' },
  ];

  // ---------- Storage (safe) ----------
  const KEY = 'sandglass.v1';
  const defaults = { theme: 'sand', sound: 'chime', numbers: true, soundOn: true, hold: true, unlocked: false, lastMin: 5 };
  let state = load();
  function load() {
    try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { return Object.assign({}, defaults); }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  // ---------- Helpers ----------
  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const isPro = () => state.unlocked;
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  }
  let toastT;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200);
  }
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  // Hold-to-activate (grown-up check and stop button)
  function holdButton(btn, ms, onDone) {
    const fill = btn.querySelector('.hold-fill');
    let start = 0, raf = 0;
    const vertical = btn.classList.contains('round-btn');
    function frame(t) {
      const p = Math.min(1, (t - start) / ms);
      if (fill) fill.style.transform = vertical ? `scaleY(${p})` : `scaleX(${p})`;
      if (p >= 1) { end(); onDone(); return; }
      raf = requestAnimationFrame(frame);
    }
    function begin(e) { e.preventDefault(); start = performance.now(); raf = requestAnimationFrame(frame); }
    function end() { cancelAnimationFrame(raf); if (fill) fill.style.transform = ''; }
    btn.addEventListener('pointerdown', begin);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, end));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------- Sheets ----------
  let openSheet = null;
  function sheet(id) {
    closeSheet();
    openSheet = $(id); openSheet.classList.add('on'); $('backdrop').classList.add('on');
  }
  function closeSheet() {
    if (openSheet) openSheet.classList.remove('on');
    $('backdrop').classList.remove('on'); openSheet = null;
  }
  $('backdrop').addEventListener('click', closeSheet);
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet));

  // ---------- Sound (synthesised, warm and quiet, no audio files) ----------
  let ctx = null, master = null;
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ctx = new AC();
        // Gentle low-pass so nothing sounds sharp, and a quiet master level
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
        master = ctx.createGain(); master.gain.value = 0.7;
        master.connect(lp).connect(ctx.destination);
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, start, dur, type, vol, attack) {
    const c = audio(); if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    const t0 = c.currentTime + start;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + (attack || 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  const PLAY = {
    // music box: soft sine with a faint octave sparkle
    chime: (s) => { [1046.5, 1318.5, 1568, 2093].forEach((f, i) => { tone(f, s + i * 0.22, 1.8, 'sine', 0.16); tone(f * 2, s + i * 0.22, 0.5, 'sine', 0.025); }); },
    bells: (s) => { [784, 988, 1175, 1568].forEach((f, i) => { tone(f, s + i * 0.18, 2.0, 'triangle', 0.11); tone(f * 2.76, s + i * 0.18, 0.5, 'sine', 0.02); }); },
    marimba: (s) => { [523.3, 659.3, 784, 1046.5, 784].forEach((f, i) => { tone(f, s + i * 0.16, 0.6, 'sine', 0.24, 0.01); tone(f * 4, s + i * 0.16, 0.07, 'sine', 0.03, 0.005); }); },
    gong: (s) => { tone(196, s, 3.5, 'sine', 0.22, 0.25); tone(294, s + 0.1, 3, 'sine', 0.1, 0.3); tone(392, s + 0.2, 2.4, 'sine', 0.05, 0.3); },
    birds: (s) => {
      const c = audio(); if (!c) return;
      for (let k = 0; k < 6; k++) {
        const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + s + k * 0.24;
        o.type = 'sine'; o.frequency.setValueAtTime(2200, t0); o.frequency.exponentialRampToValueAtTime(3200, t0 + 0.08);
        o.frequency.exponentialRampToValueAtTime(2400, t0 + 0.16);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        o.connect(g).connect(master); o.start(t0); o.stop(t0 + 0.2);
      }
    },
  };
  function playSound(id, repeats) {
    const fn = PLAY[id] || PLAY.chime;
    for (let r = 0; r < (repeats || 1); r++) fn(r * 2.6);
  }

  // ---------- Keep screen on while a timer runs (app-local ScreenOn plugin) ----------
  function keepAwake(on) {
    try {
      const Sh = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ScreenOn;
      if (Sh) Sh.set({ on: !!on }).catch(() => {});
    } catch (e) {}
  }

  // ---------- Home rendering ----------
  function lockBadge(free) { return free || isPro() ? '' : '<span class="lock" aria-label="locked">🔒</span>'; }
  function renderHome() {
    app.classList.toggle('unlocked', isPro());
    app.dataset.theme = state.theme;

    const presets = $('presets'); presets.innerHTML = '';
    FREE_PRESETS.forEach((m) => presets.appendChild(presetTile(m, true)));
    PRO_PRESETS.forEach((m) => presets.appendChild(presetTile(m, false)));
    const custom = el('button', 'tile', `✎<small>any</small>${lockBadge(false)}`);
    custom.setAttribute('aria-label', 'Choose any time');
    custom.onclick = () => (isPro() ? openCustom() : sheet('sheet-unlock'));
    presets.appendChild(custom);

    const routines = $('routines'); routines.innerHTML = '';
    ROUTINES.forEach((r) => {
      const b = el('button', 'tile', `${r.icon}<small>${r.label} · ${r.min}m</small>${lockBadge(r.free)}`);
      b.setAttribute('aria-label', `${r.label}, ${r.min} minutes`);
      b.onclick = () => (r.free || isPro() ? startTimer(r.min, r.icon, r.done) : sheet('sheet-unlock'));
      routines.appendChild(b);
    });

    const themes = $('themes'); themes.innerHTML = '';
    THEMES.forEach((t) => {
      const b = el('button', 'swatch' + (state.theme === t.id ? ' on' : ''), lockBadge(t.free));
      b.style.background = t.color; b.setAttribute('aria-label', `${t.name} colours`);
      b.onclick = () => {
        if (!(t.free || isPro())) return sheet('sheet-unlock');
        state.theme = t.id; save(); renderHome();
      };
      themes.appendChild(b);
    });
  }
  function presetTile(m, free) {
    const b = el('button', 'tile', `${m}<small>min</small>${lockBadge(free)}`);
    b.setAttribute('aria-label', `${m} minute${m > 1 ? 's' : ''}`);
    b.onclick = () => (free || isPro() ? startTimer(m) : sheet('sheet-unlock'));
    return b;
  }

  // ---------- Custom time ----------
  function setCustom(v) { v = Math.max(1, Math.min(120, v | 0)); $('c-val').textContent = v; $('c-range').value = v; return v; }
  function openCustom() { setCustom(state.lastMin || 25); sheet('sheet-custom'); }
  $('c-minus').onclick = () => setCustom(+$('c-range').value - 1);
  $('c-plus').onclick = () => setCustom(+$('c-range').value + 1);
  $('c-range').oninput = (e) => setCustom(+e.target.value);
  $('c-start').onclick = () => { const v = +$('c-range').value; state.lastMin = v; save(); closeSheet(); startTimer(v); };

  // ---------- Timer ----------
  // Uses wall-clock end time so it stays accurate if the app is backgrounded.
  let total = 0, endAt = 0, pausedLeft = null, raf = 0, last = { min: 5, icon: '', done: '' };
  const top = $('sand-top'), bottom = $('sand-bottom'), stream = $('stream');

  function startTimer(min, icon, done) {
    audio(); // unlock audio on a user gesture
    last = { min, icon: icon || '', done: done || '' };
    total = min * 60 * 1000; endAt = Date.now() + total; pausedLeft = null;
    $('run-icon').textContent = last.icon;
    $('btn-pause').textContent = '⏸'; $('btn-pause').setAttribute('aria-label', 'Pause');
    $('run').classList.remove('paused');
    $('stop-hint').style.visibility = state.hold ? 'visible' : 'hidden';
    show('run'); keepAwake(true); tick();
  }
  function remaining() { return pausedLeft != null ? pausedLeft : Math.max(0, endAt - Date.now()); }
  function fmt(ms) {
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
  }
  function draw(p) { // p = fraction elapsed 0..1
    const r = 1 - p;
    // Top: surface drops toward the neck (y=148). Non-linear so the change is visible early and late.
    const topH = 112 * Math.pow(r, 0.7);
    top.setAttribute('y', (148 - topH).toFixed(1)); top.setAttribute('height', topH.toFixed(1));
    // Bottom: a soft mound that grows from the base (y=270).
    const h = 105 * Math.pow(p, 0.8), base = 270, peak = base - h, shoulder = base - h * 0.55;
    bottom.setAttribute('d', `M30,${base} L30,${shoulder} Q70,${shoulder} 100,${peak} Q130,${shoulder} 170,${shoulder} L170,${base} Z`);
    stream.setAttribute('y2', Math.max(150, peak).toFixed(1));
    stream.style.display = p > 0 && p < 1 ? '' : 'none';
  }
  function tick() {
    cancelAnimationFrame(raf);
    const left = remaining();
    draw(total ? 1 - left / total : 1);
    $('time-left').textContent = state.numbers ? fmt(left) : '';
    if (left <= 0) return finish();
    if (pausedLeft == null) raf = requestAnimationFrame(tick);
  }
  function stopTimer() { cancelAnimationFrame(raf); pausedLeft = null; keepAwake(false); show('home'); }
  function finish() {
    keepAwake(false);
    $('done-sub').textContent = last.done || 'The sand has all fallen.';
    show('done');
    if (state.soundOn) playSound(state.sound, 2);
    if (state.soundOn) { try { navigator.vibrate && navigator.vibrate([120, 80, 120]); } catch (e) {} } // short, and off with sounds
    const box = $('floaters'); box.innerHTML = '';
    if (reducedMotion()) return;
    const glyphs = ['💛', '⭐', '🌸', '✨', '💗', '☁️'];
    for (let i = 0; i < 16; i++) {
      const s = el('span', 'floater', glyphs[i % glyphs.length]);
      s.style.left = (4 + Math.random() * 90) + 'vw';
      s.style.animationDelay = (Math.random() * 2.4).toFixed(2) + 's';
      s.style.fontSize = (20 + Math.random() * 14).toFixed(0) + 'px';
      box.appendChild(s);
    }
  }
  $('btn-pause').onclick = () => {
    if (pausedLeft == null) {
      pausedLeft = Math.max(0, endAt - Date.now()); cancelAnimationFrame(raf);
      $('btn-pause').textContent = '▶'; $('btn-pause').setAttribute('aria-label', 'Resume');
      $('run').classList.add('paused'); keepAwake(false);
    } else {
      endAt = Date.now() + pausedLeft; pausedLeft = null;
      $('btn-pause').textContent = '⏸'; $('btn-pause').setAttribute('aria-label', 'Pause');
      $('run').classList.remove('paused'); keepAwake(true); tick();
    }
  };
  // Stop: hold (default) or tap, per setting
  holdButton($('btn-stop'), 1200, () => { if (state.hold) stopTimer(); });
  $('btn-stop').addEventListener('click', () => { if (!state.hold) stopTimer(); });
  $('btn-again').onclick = () => startTimer(last.min, last.icon, last.done);
  $('btn-home').onclick = () => show('home');
  document.addEventListener('visibilitychange', () => { if (!document.hidden && $('run').classList.contains('active')) tick(); });

  // ---------- Settings ----------
  function renderSettings() {
    $('s-numbers').checked = state.numbers; $('s-sound').checked = state.soundOn; $('s-hold').checked = state.hold;
    const box = $('sounds'); box.innerHTML = '';
    SOUNDS.forEach((s) => {
      const b = el('button', 'chip' + (state.sound === s.id ? ' on' : ''), s.label + lockBadge(s.free));
      b.onclick = () => {
        if (!(s.free || isPro())) return sheet('sheet-unlock');
        state.sound = s.id; save(); playSound(s.id, 1); renderSettings();
      };
      box.appendChild(b);
    });
  }
  $('btn-settings').onclick = () => { renderSettings(); sheet('sheet-settings'); };
  $('s-numbers').onchange = (e) => { state.numbers = e.target.checked; save(); };
  $('s-sound').onchange = (e) => { state.soundOn = e.target.checked; save(); };
  $('s-hold').onchange = (e) => { state.hold = e.target.checked; save(); };

  // ---------- Purchases: shared kit (kit/kidsafe.js) -> grown-up question -> Google Play ----------
  const KidSafe = window.KidSafe;
  function setStatus(msg) { $('buy-status').textContent = msg || ''; }
  function setUnlocked(v) { state.unlocked = v; save(); renderHome(); if (openSheet && openSheet.id === 'sheet-settings') renderSettings(); }
  function afterUnlock(r) {
    if (!r || r.cancelled) return setStatus('');
    if (r.unlocked) { setUnlocked(true); closeSheet(); toast(r.simulated ? 'Preview mode: unlocked (no store here)' : 'Unlocked. Thank you!'); }
    else if (r.pending) setStatus('Payment is pending with Google Play. It unlocks once it goes through.');
    else setStatus('No purchase found on this Google account.');
  }
  const failed = () => setStatus('Google Play isn’t available right now. Please try again later.');
  $('btn-buy').onclick = () => { setStatus(''); KidSafe.unlock.buy('Unlocking all of Sandglass costs money. A grown-up needs to say yes.').then(afterUnlock, failed); };
  $('btn-restore').onclick = () => { setStatus(''); KidSafe.unlock.restore().then(afterUnlock, failed); };
  $('btn-unlock-banner').onclick = () => { setStatus(''); sheet('sheet-unlock'); };
  KidSafe.unlock.price().then((p) => { if (p && p.price) $('price').textContent = p.price; }).catch(() => {});
  // Google Play's on-device record decides, so a reinstall restores the unlock and a refund removes it.
  if (KidSafe.isNative) KidSafe.unlock.status().then((st) => { if (!!st.unlocked !== !!state.unlocked) setUnlocked(!!st.unlocked); }).catch(() => {});

  // System back button (the kit's KidSafeShell plugin asks window.goBack first). Returns true if it handled it.
  window.goBack = () => {
    if (document.querySelector('.ks-backdrop')) return true; // the kit's question box handles its own buttons
    if (openSheet) { closeSheet(); return true; }
    if ($('done').classList.contains('active')) { show('home'); return true; }
    if ($('run').classList.contains('active')) { toast(state.hold ? 'Hold ⏹ to stop' : 'Tap ⏹ to stop'); return true; }
    return false;
  };

  // ---------- Boot ----------
  renderHome();
})();
