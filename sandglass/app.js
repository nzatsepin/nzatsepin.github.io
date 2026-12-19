/* Sandglass – visual sand timer. Offline, no ads, no data collection. */
(function () {
  'use strict';

  // ---------- Config ----------
  const FREE_PRESETS = [1, 2, 5, 10];
  const PRO_PRESETS = [15, 20, 30, 45, 60];
  const ROUTINES = [
    { id: 'teeth', icon: '🪥', label: 'Teeth', min: 2, free: true, done: 'Sparkly clean teeth!', half: 'Keep brushing!', every: 20, guide: true },
    { id: 'tidy', icon: '🧸', label: 'Tidy up', min: 10, done: 'Everything’s tidy. Lovely!', half: 'Keep tidying!' },
    { id: 'homework', icon: '📚', label: 'Homework', min: 20, done: 'Time for a little break.', half: 'Halfway there' },
    { id: 'reading', icon: '📖', label: 'Reading', min: 15, done: 'What a nice story time.', half: 'Keep reading' },
    { id: 'ready', icon: '👟', label: 'Get ready', min: 5, done: 'Ready to go!', half: 'Halfway. Shoes on?' },
    { id: 'screen', icon: '📺', label: 'Screen time', min: 15, done: 'Screen time is finished.', half: 'Halfway through screen time' },
    { id: 'bath', icon: '🛁', label: 'Bath', min: 10, done: 'All clean and cosy.', half: 'Halfway there' },
    { id: 'bed', icon: '🌙', label: 'Bedtime', min: 15, done: 'Sweet dreams.', half: 'Halfway there' },
  ];
  // Six brushing areas, 20 s each over 2 minutes
  const BRUSH_STEPS = [
    'Top left: outside and inside',
    'Top front: little circles, and the backs',
    'Top right: outside and inside',
    'Bottom left: outside and inside',
    'Bottom front: little circles, and the backs',
    'Bottom right: outside and inside',
  ];
  // After brushing: one picture at a time, moving on by itself (no taps needed)
  const AFTER_STEPS = [
    { pic: '💦', text: 'Spit. Don’t swallow' },
    { pic: '💧', text: 'Rinse' },
    { pic: '🪥', text: 'Wash your brush' },
    { pic: '🧼', text: 'Wash your mouth' },
  ];
  const EXTRA = { id: 'extra', icon: '🪥', label: 'Extra brushing', min: 0.5, done: 'Extra sparkly!', half: 'Nearly done' };
  const THEMES = [
    { id: 'sand', name: 'Peach sand', color: '#f7c98b', free: true },
    { id: 'ocean', name: 'Sky', color: '#9fd3f5' },
    { id: 'lemon', name: 'Lemon', color: '#ffe08a' },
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
  const defaults = { theme: 'sand', sound: 'chime', numbers: true, soundOn: true, cues: true, bigTeeth: false, hold: true, unlocked: false, lastMin: 5, times: {} };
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
  // Quiet reminders while the timer runs
  const CUE = {
    tick: () => tone(660, 0, 0.35, 'sine', 0.06),
    note: () => { tone(784, 0, 0.9, 'sine', 0.09); tone(1046.5, 0.28, 1.1, 'sine', 0.08); },
    blip: () => tone(587.3, 0, 0.16, 'sine', 0.05, 0.01),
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
  const rMin = (r) => (state.times && state.times[r.id]) || r.min;
  function renderHome() {
    app.classList.toggle('unlocked', isPro());
    if (!THEMES.some((t) => t.id === state.theme)) state.theme = 'sand';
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
      const m = rMin(r);
      const b = el('button', 'tile', `${r.icon}<small>${r.label} · ${m}m</small>${lockBadge(r.free)}`);
      b.setAttribute('aria-label', `${r.label}, ${m} minutes`);
      b.onclick = () => (r.free || isPro() ? startTimer(m, r) : sheet('sheet-unlock'));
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
  let total = 0, endAt = 0, pausedLeft = null, raf = 0, last = { min: 5, r: null }, cues = [], cueT = 0;
  const top = $('sand-top'), bottom = $('sand-bottom'), stream = $('stream');

  // Reminders scale with the length: short timers get a halfway note and a soft 3-2-1;
  // longer ones add "one minute left"; long ones add quarter marks and "five minutes left".
  function makeCues(min, r) {
    const T = min * 60000, out = [], add = (at, kind, msg) => { if (at > 0 && at < T) out.push({ at, kind, msg, done: false }); };
    const every = r && r.guide ? T / BRUSH_STEPS.length : r && r.every ? r.every * 1000 : 0;
    if (every) for (let k = 1; k * every < T - 1; k++) if (Math.abs(k * every - T / 2) > 1) add(k * every, 'tick', '');
    add(T / 2, 'note', (r && r.half) || 'Halfway');
    if (min > 15) { add(T / 4, 'tick', 'A quarter done'); add(T * 3 / 4, 'tick', 'Nearly there'); add(T - 300000, 'note', 'Five minutes left'); }
    if (min > 3) add(T - 60000, 'note', 'One minute left');
    [3, 2, 1].forEach((s) => add(T - s * 1000, 'blip', ''));
    return out.sort((a, b) => a.at - b.at);
  }
  function showCue(msg) {
    if (!msg) return;
    const c = $('cue'); c.textContent = msg; c.classList.add('on');
    clearTimeout(cueT); cueT = setTimeout(() => c.classList.remove('on'), 4500);
  }
  function runCues(elapsed) {
    for (const c of cues) {
      if (c.done || c.at > elapsed) continue;
      c.done = true;
      if (elapsed - c.at > 2000) continue; // skipped past (app was in the background): stay quiet
      showCue(c.msg);
      if (state.soundOn && state.cues) CUE[c.kind]();
    }
  }

  // Brushing guide: a still picture that changes only when the area changes
  let brushStep = -1;
  function drawGuide(elapsed) {
    const i = Math.min(BRUSH_STEPS.length - 1, Math.floor(elapsed / (total / BRUSH_STEPS.length)));
    if (i === brushStep) return;
    brushStep = i;
    document.querySelectorAll('.tooth-seg').forEach((e) => e.classList.toggle('on', +e.dataset.i === i));
    // Older kids: the new back teeth come in behind the baby teeth, so side areas say "right to the back"
    const side = i !== 1 && i !== 4;
    $('brush-step').textContent = state.bigTeeth && side ? BRUSH_STEPS[i].replace(': outside and inside', ': outside, inside, right to the back') : BRUSH_STEPS[i];
  }

  function startTimer(min, r) {
    audio(); // unlock audio on a user gesture
    last = { min, r: r || null };
    total = min * 60 * 1000; endAt = Date.now() + total; pausedLeft = null;
    cues = makeCues(min, last.r); $('cue').classList.remove('on'); $('cue').textContent = '';
    $('run-icon').textContent = last.r ? last.r.icon : '';
    const guide = !!(last.r && last.r.guide);
    $('gum-note').textContent = state.bigTeeth ? 'Gentle on gums. Extra love for your grown-up teeth' : 'Gentle on your gums';
    $('brush-guide').hidden = !guide; $('run').classList.toggle('with-guide', guide); brushStep = -1;
    if (guide) showCue('🚰 Tap off while you brush');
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
    drawFace(p, peak);
  }

  // A face made of darker sand: it starts in the top bulb, the smile slips through the neck first,
  // then one eye, then the other. After halfway it gathers again, bit by bit, in the bottom pile.
  const NECK = { x: 100, y: 150 };
  const FEATS = [
    { top: 'f-smile', bot: 'b-smile', hx: 100, hy: 108, bx: 100, by: 254, fall: [0.12, 0.22], form: [0.74, 0.84], spin: 80 },
    { top: 'f-eye1', bot: 'b-eye1', hx: 86, hy: 90, bx: 86, by: 238, fall: [0.26, 0.34], form: [0.54, 0.62], spin: 0 },
    { top: 'f-eye2', bot: 'b-eye2', hx: 114, hy: 90, bx: 114, by: 238, fall: [0.38, 0.46], form: [0.63, 0.71], spin: 0 },
  ].map((f) => Object.assign(f, { tEl: $(f.top), bEl: $(f.bot) }));
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ease = (t) => t * t * (3 - 2 * t);
  function drawFace(p, peak) {
    FEATS.forEach((f) => {
      const t = clamp01((p - f.fall[0]) / (f.fall[1] - f.fall[0]));
      let x, y, s = 1, o = 1, rot = 0;
      if (t < 0.7) { const u = ease(t / 0.7); x = f.hx + (NECK.x - f.hx) * u; y = f.hy + (NECK.y - f.hy) * u; rot = f.spin * u; s = 1 - 0.35 * u; }
      else { const u = (t - 0.7) / 0.3; x = NECK.x; y = NECK.y + (peak - NECK.y) * u; rot = f.spin; s = 0.65 - 0.3 * u; o = 1 - u; }
      f.tEl.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot.toFixed(0)}) scale(${s.toFixed(2)})`);
      f.tEl.style.opacity = t >= 1 ? 0 : o.toFixed(2);
      const v = ease(clamp01((p - f.form[0]) / (f.form[1] - f.form[0])));
      f.bEl.setAttribute('transform', `translate(${f.bx},${(f.by - 5 * (1 - v)).toFixed(1)})`);
      f.bEl.style.opacity = v.toFixed(2);
    });
  }
  function tick() {
    cancelAnimationFrame(raf);
    const left = remaining();
    draw(total ? 1 - left / total : 1);
    if (pausedLeft == null) runCues(total - left);
    if (last.r && last.r.guide) drawGuide(total - left);
    $('time-left').textContent = state.numbers ? fmt(left) : '';
    if (left <= 0) return finish();
    if (pausedLeft == null) raf = requestAnimationFrame(tick);
  }
  function stopTimer() { cancelAnimationFrame(raf); pausedLeft = null; keepAwake(false); show('home'); }
  function finish() {
    keepAwake(false);
    $('done-sub').textContent = (last.r && last.r.done) || 'The sand has all fallen.';
    $('sugar').hidden = !(last.r && last.r.id === 'teeth');
    const brushed = !!(last.r && (last.r.id === 'teeth' || last.r.id === 'extra'));
    $('after').hidden = !brushed; $('done').classList.toggle('with-after', brushed);
    if (brushed) showAfter(0);
    show('done');
    if (state.soundOn) playSound(state.sound, 2);
    if (state.soundOn) { try { navigator.vibrate && navigator.vibrate([120, 80, 120]); } catch (e) {} } // short, and off with sounds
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
  $('btn-again').onclick = () => startTimer(last.min, last.r);
  $('btn-home').onclick = () => show('home');
  $('btn-extra').onclick = () => startTimer(EXTRA.min, EXTRA);
  const AFTER_MS = 4000; // each picture stays 4 s, then the next one comes
  let afterT = 0;
  function showAfter(i) {
    clearTimeout(afterT);
    const done = i >= AFTER_STEPS.length, s = done ? { pic: '✨', text: 'All clean!' } : AFTER_STEPS[i];
    $('after-pic').textContent = s.pic; $('after-text').textContent = s.text;
    const dots = $('after-dots'); dots.innerHTML = '';
    AFTER_STEPS.forEach((_, k) => { const d = document.createElement('i'); if (k < i) d.className = 'on'; else if (k === i) d.className = 'now'; dots.appendChild(d); });
    if (!done) afterT = setTimeout(() => { if ($('done').classList.contains('active')) showAfter(i + 1); }, AFTER_MS);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && $('run').classList.contains('active')) tick(); });

  // ---------- Settings ----------
  function renderSettings() {
    $('s-numbers').checked = state.numbers; $('s-sound').checked = state.soundOn; $('s-cues').checked = state.cues; $('s-big').checked = state.bigTeeth; $('s-hold').checked = state.hold;
    const rt = $('r-times'); rt.innerHTML = '';
    ROUTINES.forEach((r) => {
      const ok = r.free || isPro(), row = el('div', 'row rtime' + (ok ? '' : ' locked'));
      row.innerHTML = `<span>${r.icon} ${r.label}${lockBadge(r.free)}</span><span class="mini-step"><button class="mini" aria-label="${r.label} less">−</button><b>${rMin(r)} min</b><button class="mini" aria-label="${r.label} more">+</button></span>`;
      const [minus, plus] = row.querySelectorAll('button');
      const step = (d) => {
        if (!ok) return sheet('sheet-unlock');
        const v = Math.max(1, Math.min(120, rMin(r) + d));
        state.times = state.times || {}; if (v === r.min) delete state.times[r.id]; else state.times[r.id] = v;
        save(); renderHome(); renderSettings();
      };
      minus.onclick = () => step(-1); plus.onclick = () => step(1);
      rt.appendChild(row);
    });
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
  $('s-big').onchange = (e) => { state.bigTeeth = e.target.checked; save(); };
  $('s-cues').onchange = (e) => { state.cues = e.target.checked; save(); };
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
