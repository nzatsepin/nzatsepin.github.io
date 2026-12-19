/*
 * KidSafe web layer for the shared kit.
 * - Grown-up gate (before purchases, settings or anything that leaves the app)
 * - One-off unlock through the native KidSafe plugin (Google Play Billing)
 * - Local-only storage (nothing leaves the device)
 * - Read-aloud through the device's offline text-to-speech (Android WebView has no speechSynthesis)
 * - System back button: define window.goBack() returning true when the page closed something
 *
 * Works in a plain browser too: purchases are simulated there so the
 * artifact preview keeps working. No network calls anywhere in this file.
 */
(function () {
  'use strict';

  var NS = 'kidsafe:';
  var native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var plugin = native && window.Capacitor.Plugins ? window.Capacitor.Plugins.KidSafe : null;
  var shell = native && window.Capacitor.Plugins ? window.Capacitor.Plugins.KidSafeShell : null;

  /* ---------- Local storage (on this device only) ---------- */
  var storage = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(NS + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(NS + key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },
    remove: function (key) {
      try { window.localStorage.removeItem(NS + key); } catch (e) { /* ignore */ }
    }
  };

  /* ---------- Grown-up gate ---------- */
  var ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
    'eighteen', 'nineteen'];
  function words(n) { return ONES[n]; }
  function rand(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

  var LOCK_KEY = 'gateLockedUntil';
  var MAX_TRIES = 3;
  var LOCK_MS = 60 * 1000;
  var gateOpen = false;

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function injectStyles() {
    if (document.getElementById('kidsafe-style')) return;
    var css = [
      '.ks-backdrop{position:fixed;inset:0;background:rgba(20,24,40,.72);display:flex;align-items:center;justify-content:center;z-index:2147483000;padding:16px}',
      '.ks-card{background:#fffdf7;color:#1d2233;border-radius:20px;max-width:420px;width:100%;padding:24px;font:18px/1.4 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.3)}',
      '.ks-card h2{font-size:22px;margin:0 0 8px}',
      '.ks-q{font-size:24px;font-weight:700;margin:12px 0}',
      '.ks-input{font-size:28px;width:100%;box-sizing:border-box;padding:10px 12px;border:2px solid #6b7393;border-radius:12px;min-height:56px}',
      '.ks-row{display:flex;gap:12px;margin-top:16px}',
      '.ks-btn{flex:1;min-height:56px;font-size:20px;border-radius:14px;border:0;cursor:pointer}',
      '.ks-ok{background:#2f6f4f;color:#fff}',
      '.ks-cancel{background:#e4e6ee;color:#1d2233}',
      '.ks-msg{min-height:1.4em;margin-top:8px;color:#8a2b2b}',
      '.ks-btn:focus-visible,.ks-input:focus-visible{outline:4px solid #1f5fbf;outline-offset:2px}'
    ].join('');
    var style = el('style', { id: 'kidsafe-style' });
    style.textContent = css;
    document.head.appendChild(style);
  }

  /**
   * Ask a grown-up to answer a question a young child can't easily read or solve.
   * Resolves true if answered correctly, false if cancelled or locked out.
   */
  function openGate(options) {
    options = options || {};
    if (gateOpen) return Promise.resolve(false);
    injectStyles();

    return new Promise(function (resolve) {
      var lockedUntil = storage.get(LOCK_KEY, 0);
      var tries = 0;
      var a, b;
      var lastFocus = document.activeElement;
      gateOpen = true;

      var backdrop = el('div', { 'class': 'ks-backdrop' });
      var card = el('div', { 'class': 'ks-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ks-title' });
      var title = el('h2', { id: 'ks-title' }, 'Grown-ups only');
      var why = el('p', null, options.reason || 'Please ask a grown-up to help with this part.');
      var q = el('p', { 'class': 'ks-q', id: 'ks-q' });
      var input = el('input', { 'class': 'ks-input', type: 'text', inputmode: 'numeric', autocomplete: 'off',
        'aria-labelledby': 'ks-q', pattern: '[0-9]*', maxlength: '4' });
      var msg = el('p', { 'class': 'ks-msg', role: 'status', 'aria-live': 'polite' });
      var row = el('div', { 'class': 'ks-row' });
      var cancel = el('button', { 'class': 'ks-btn ks-cancel', type: 'button' }, 'Go back');
      var ok = el('button', { 'class': 'ks-btn ks-ok', type: 'button' }, 'Continue');
      row.appendChild(cancel); row.appendChild(ok);
      [title, why, q, input, msg, row].forEach(function (n) { card.appendChild(n); });
      backdrop.appendChild(card);

      function newQuestion() {
        a = rand(12, 19); b = rand(3, 9);
        q.textContent = 'What is ' + words(a) + ' times ' + words(b) + '? Type the number.';
        input.value = '';
      }
      function close(result) {
        gateOpen = false;
        document.removeEventListener('keydown', onKey, true);
        backdrop.remove();
        if (lastFocus && lastFocus.focus) lastFocus.focus();
        resolve(result);
      }
      function locked() {
        var left = Math.ceil((storage.get(LOCK_KEY, 0) - Date.now()) / 1000);
        if (left > 0) {
          msg.textContent = 'Too many tries. Please wait ' + left + ' seconds, then try again.';
          input.disabled = true; ok.disabled = true;
          return true;
        }
        input.disabled = false; ok.disabled = false;
        return false;
      }
      function submit() {
        if (locked()) return;
        var answer = parseInt(input.value, 10);
        if (answer === a * b) { close(true); return; }
        tries += 1;
        if (tries >= MAX_TRIES) {
          storage.set(LOCK_KEY, Date.now() + LOCK_MS);
          locked();
          return;
        }
        msg.textContent = 'That is not right. Here is a new question.';
        newQuestion();
        input.focus();
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); close(false); }
        if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); submit(); }
        if (e.key === 'Tab') { // keep focus inside the dialog
          var f = [input, cancel, ok].filter(function (n) { return !n.disabled; });
          var i = f.indexOf(document.activeElement);
          if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
          else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        }
      }

      cancel.addEventListener('click', function () { close(false); });
      ok.addEventListener('click', submit);
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(backdrop);
      newQuestion();
      if (lockedUntil > Date.now()) locked();
      input.focus();
    });
  }

  /* ---------- One-off unlock ---------- */
  var SIM_KEY = 'simUnlocked'; // browser preview only

  var unlock = {
    /** {unlocked:boolean}. Native: from the device's cached Play purchase record. */
    status: function () {
      if (!plugin) return Promise.resolve({ unlocked: !!storage.get(SIM_KEY, false), simulated: true });
      return plugin.getStatus();
    },
    /** {price:string|null}, formatted by Google Play in the buyer's currency. */
    price: function () {
      if (!plugin) return Promise.resolve({ price: null, simulated: true });
      return plugin.getPrice().catch(function () { return { price: null }; });
    },
    /** Grown-up gate first, then Google Play's own purchase sheet. */
    buy: function (reason) {
      return openGate({ reason: reason || 'Unlocking the full app costs money. A grown-up needs to say yes.' })
        .then(function (passed) {
          if (!passed) return { unlocked: false, cancelled: true };
          if (!plugin) { storage.set(SIM_KEY, true); return { unlocked: true, simulated: true }; }
          return plugin.purchase();
        });
    },
    /** Re-checks Play's record, e.g. after reinstalling. Behind the gate as well. */
    restore: function () {
      return openGate({ reason: 'Checking an earlier purchase. A grown-up needs to say yes.' })
        .then(function (passed) {
          if (!passed) return { unlocked: false, cancelled: true };
          if (!plugin) return { unlocked: !!storage.get(SIM_KEY, false), simulated: true };
          return plugin.restore();
        });
    }
  };

  /* ---------- Read-aloud (on this device only) ---------- */
  var speech = {
    /** Speaks text with the device's own voice. opts: {rate, pitch} between 0.5 and 1.5. */
    say: function (text, opts) {
      opts = opts || {};
      text = String(text == null ? '' : text).slice(0, 2000);
      if (shell) return shell.speak({ text: text, rate: opts.rate, pitch: opts.pitch }).catch(function () {});
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        var u = new window.SpeechSynthesisUtterance(text);
        u.rate = opts.rate || 0.95; u.pitch = opts.pitch || 1.08;
        window.speechSynthesis.speak(u);
      }
      return Promise.resolve();
    },
    stop: function () {
      if (shell) return shell.stop().catch(function () {});
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      return Promise.resolve();
    }
  };

  window.KidSafe = Object.freeze({
    isNative: native,
    storage: storage,
    gate: { open: openGate },
    unlock: unlock,
    speech: speech
  });
})();
