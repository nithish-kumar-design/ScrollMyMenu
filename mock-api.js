'use strict';
// The demo's stand-in for the server. It answers the same requests the portal makes (/api/...), but everything
// happens in this browser tab: no SMS, no AI, no database. Needs fflate.js, qrcode.js and demo-shared.js first.
(function () {
  var D = window.SMDemo;
  var KEY = 'scrollmymenu_demo_v1';
  var TIMING = { read: 3500, organise: 1000, perImage: 320 }; // milliseconds, so the progress screens look like the real thing

  var SAMPLE = {
    name: 'Sample Café',
    categories: [
      { name: 'Coffee', items: [['Espresso', '₹120', 'Single shot, rich and bold'], ['Cappuccino', '₹170', 'Espresso with steamed milk foam'], ['Cold Coffee', '₹190', 'Chilled, blended with ice cream'], ['Filter Coffee', '₹90', 'South Indian style']] },
      { name: 'Breakfast', items: [['Masala Omelette', '₹150', 'Three eggs, onion, chilli, toast'], ['Avocado Toast', '₹260', 'Sourdough, avocado, poached egg'], ['Pancake Stack', '₹230', 'Maple syrup and butter'], ['Poha', '₹110', '']] },
      { name: 'Sandwiches', items: [['Grilled Cheese', '₹180', 'Three cheeses on thick bread'], ['Chicken Club', '₹290', 'Grilled chicken, bacon, lettuce'], ['Paneer Tikka Sandwich', '₹210', '']] },
      { name: 'Desserts', items: [['Brownie with Ice Cream', '₹210', 'Warm walnut brownie'], ['Cheesecake', '₹240', 'Baked New York style'], ['Tiramisu', '', 'Ask at the counter']] },
      { name: 'Cold Drinks', items: [['Fresh Lime Soda', '₹90', 'Sweet, salted or mixed'], ['Mango Shake', '₹160', ''], ['Iced Tea', '₹140', 'Peach or lemon']] }
    ]
  };
  var TOTAL = SAMPLE.categories.reduce(function (n, c) { return n + c.items.length; }, 0);

  // ---- tiny storage (falls back to memory if the browser blocks it) ----
  var memory = {};
  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return memory; } }
  var state = read();
  function persist() { memory = state; try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }

  function fail(status, code, message) { var e = new Error(message); e.status = status; e.code = code; return e; }
  function rid(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]; }).join(''); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function normalizePhone(input) {
    var s = String(input || '').trim(), plus = s.charAt(0) === '+';
    s = s.replace(/\D/g, '');
    if (!s) return null;
    if (!plus) { if (s.length === 10) s = '91' + s; else if (s.length === 11 && s.charAt(0) === '0') s = '91' + s.slice(1); }
    return s.length >= 8 && s.length <= 15 ? '+' + s : null;
  }
  function mask(p) { return p.slice(0, 3) + ' ' + new Array(Math.max(0, p.length - 7) + 1).join('•') + p.slice(-4); }

  // ---- login (codes are kept in this page only) ----
  var codes = {};
  function requestOtp(body) {
    var phone = normalizePhone(body && body.phone);
    if (!phone) throw fail(400, 'phone', 'Please enter a valid mobile number.');
    var prev = codes[phone];
    if (prev && Date.now() - prev.sentAt < 30000) throw fail(429, 'wait', 'Please wait a few seconds before asking for another code.');
    var code = String(Math.floor(Math.random() * 900000) + 100000);
    codes[phone] = { code: code, sentAt: Date.now(), tries: 0 };
    return { ok: true, phone: mask(phone), demoCode: code };
  }
  function verifyOtp(body) {
    var phone = normalizePhone(body && body.phone), o = phone && codes[phone];
    if (!o) throw fail(400, 'expired', 'That code has expired. Please ask for a new one.');
    if (o.tries >= 5) { delete codes[phone]; throw fail(400, 'locked', 'Too many wrong tries. Please ask for a new code.'); }
    o.tries += 1;
    if (String((body && body.code) || '').replace(/\D/g, '') !== o.code) throw fail(401, 'wrong', 'That code is not right. Please check and try again.');
    delete codes[phone];
    if (!state.session || state.session.phone !== phone) state = { session: { phone: phone } }; // a different number starts fresh
    persist();
    return { ok: true };
  }

  // ---- the store and the job ----
  function publicStore(store) {
    return { name: store.name, categories: store.categories.map(function (c) { return { name: c.name, items: c.items.map(function (i) { return { title: i.title, price: i.price, subtext: i.subtext, image: i.image }; }) }; }) };
  }
  function base() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }
  function ownerView(store) {
    return { id: store.id, name: store.name, demo: true, url: base() + 'menu.html#' + D.packStore(publicStore(store)), categories: store.categories, updatedAt: store.updatedAt };
  }

  function ensureStore(job) {
    if (state.store && state.store.jobId === job.id) return;
    var n = 0;
    state.store = {
      id: rid(8), jobId: job.id, name: SAMPLE.name, createdAt: Date.now(), updatedAt: Date.now(),
      categories: SAMPLE.categories.map(function (c) { return { name: c.name, items: c.items.map(function (i) { n += 1; return { id: 'i' + n, title: i[0], price: i[1], subtext: i[2], image: '', color: '' }; }) }; })
    };
    persist();
  }
  function applyImages(done) {
    var n = 0, changed = false;
    state.store.categories.forEach(function (c) {
      c.items.forEach(function (i) { n += 1; if (n <= done && !i.image) { i.image = 'd'; i.color = D.demoColor(c.name); changed = true; } });
    });
    if (changed) persist();
  }
  function jobView(job) {
    var t = Date.now() - job.startedAt, t1 = TIMING.read, t2 = t1 + TIMING.organise;
    var v = { id: job.id, step: 'reading', message: 'Reading your menu…', percent: 3, storeId: null, imagesDone: 0, imagesTotal: 0, error: null, elapsedMs: t, demo: true };
    if (t < t1) { v.percent = 3 + Math.round((t / t1) * 37); return v; }
    if (t < t2) { v.step = 'organizing'; v.message = 'Organising categories and prices…'; v.percent = 45; return v; }
    ensureStore(job);
    var done = Math.min(TOTAL, Math.floor((t - t2) / TIMING.perImage));
    applyImages(done);
    v.storeId = state.store.id; v.imagesTotal = TOTAL; v.imagesDone = done;
    if (done < TOTAL) { v.step = 'images'; v.message = 'Making photos for your items…'; v.percent = 55 + Math.round((done / TOTAL) * 44); } else { v.step = 'done'; v.message = 'All done'; v.percent = 100; v.elapsedMs = t2 + TOTAL * TIMING.perImage; }
    return v;
  }

  function needLogin() { if (!state.session) throw fail(401, 'login', 'Please log in first.'); }

  function patchStore(id, b) {
    needLogin();
    var s = state.store;
    if (!s || s.id !== id) throw fail(404, 'not_found', 'Not found.');
    var clip = function (v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); };
    b = b || {};
    if (b.name !== undefined) { var nm = clip(b.name, 60); if (!nm) throw fail(400, 'name', 'Please enter a store name.'); s.name = nm; }
    (Array.isArray(b.items) ? b.items : []).forEach(function (e) {
      s.categories.forEach(function (c) {
        var idx = c.items.findIndex(function (x) { return x.id === e.id; });
        if (idx < 0) return;
        if (e.delete) { c.items.splice(idx, 1); return; }
        var it = c.items[idx];
        if (e.title !== undefined) { var t = clip(e.title, 80); if (t) it.title = t; }
        if (e.price !== undefined) it.price = clip(e.price, 40);
        if (e.subtext !== undefined) it.subtext = clip(e.subtext, 140);
      });
    });
    s.categories = s.categories.filter(function (c) { return c.items.length; });
    if (!s.categories.length) throw fail(400, 'empty', 'A menu needs at least one item.');
    s.updatedAt = Date.now();
    persist();
    return { store: ownerView(s) };
  }

  // ---- the requests the portal makes ----
  async function api(path, opts) {
    opts = opts || {};
    var method = opts.method || (opts.body !== undefined ? 'POST' : 'GET');
    await wait(120 + Math.random() * 120); // feels like a network
    var m;
    if (path === '/api/config') return { demo: { sms: true, extract: true, images: true }, instagram: false, limits: { maxFileMB: 10, maxTotalMB: 20, maxFiles: 5 }, defaultCountryCode: '91' };
    if (path === '/api/auth/request') return requestOtp(opts.body);
    if (path === '/api/auth/verify') return verifyOtp(opts.body);
    if (path === '/api/auth/logout') { state = {}; persist(); return { ok: true }; }
    if (path === '/api/me') {
      if (!state.session) return { loggedIn: false };
      var job = state.job ? jobView(state.job) : null;
      var store = state.store ? ownerView(state.store) : null;
      return { loggedIn: true, phone: mask(state.session.phone), store: store, job: job && (job.step !== 'done' || store) ? job : null };
    }
    if ((m = /^\/api\/jobs\/([a-z0-9]+)$/.exec(path))) {
      needLogin();
      if (!state.job || state.job.id !== m[1]) throw fail(404, 'not_found', 'Not found.');
      var jv = jobView(state.job);
      return { job: jv, store: state.store && jv.storeId ? ownerView(state.store) : null };
    }
    if ((m = /^\/api\/store\/([a-z0-9]+)$/.exec(path)) && method === 'PATCH') return patchStore(m[1], opts.body);
    throw fail(404, 'not_found', 'Not found.');
  }

  // Pretends to upload the files, then starts the make-your-menu job.
  async function upload(files, onProgress) {
    needLogin();
    if (state.job && jobView(state.job).step !== 'done') throw fail(409, 'busy', 'We are already creating your menu.');
    for (var i = 1; i <= 8; i++) { await wait(70); if (onProgress) onProgress(i / 8); }
    state.job = { id: rid(10), startedAt: Date.now(), files: (files || []).length };
    state.store = null;
    persist();
    return { job: jobView(state.job) };
  }

  // ---- QR codes drawn in the browser ----
  function qr(text) { var q = qrcode(0, 'L'); q.addData(text); q.make(); return q; }
  function qrPng(text, size) {
    var q = qr(text), n = q.getModuleCount(), margin = 3;
    var cell = Math.max(2, Math.floor(size / (n + margin * 2))), px = cell * (n + margin * 2);
    var c = document.createElement('canvas'); c.width = c.height = px;
    var x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, px, px); x.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + margin) * cell, (r + margin) * cell, cell, cell);
    return c.toDataURL('image/png');
  }
  function qrSvgUri(text) {
    var q = qr(text), n = q.getModuleCount(), margin = 3, d = '';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) d += 'M' + (k + margin) + ' ' + (r + margin) + 'h1v1h-1z';
    var total = n + margin * 2;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  window.CRAVELY_MOCK = { api: api, upload: upload, qrPng: qrPng, qrSvgUri: qrSvgUri };
})();
