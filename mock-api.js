'use strict';
// The demo's stand-in for the server. It answers the same requests the portal makes (/api/...), but everything
// happens in this browser tab: no SMS, no AI, no database. Needs fflate.js, demo-shared.js and menu-logic.js first.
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
  function persist() { memory = state; try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; /* private mode or no room left */ } }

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
    var changed = false;
    state.store.categories.forEach(function (c) {
      c.items.forEach(function (i) {
        var m = /^i(\d+)$/.exec(i.id);
        if (m && +m[1] <= done && !i.image && !i.userImage) { i.image = 'd'; i.color = D.demoColor(c.name); changed = true; }
      });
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
    if (!job.photosDone) {
      applyImages(done);
      if (done >= TOTAL) { job.photosDone = true; persist(); } // after this, the owner's own changes are never undone
    }
    v.storeId = state.store.id; v.imagesTotal = TOTAL; v.imagesDone = done;
    if (done < TOTAL) { v.step = 'images'; v.message = 'Making photos for your items…'; v.percent = 55 + Math.round((done / TOTAL) * 44); } else { v.step = 'done'; v.message = 'All done'; v.percent = 100; v.elapsedMs = t2 + TOTAL * TIMING.perImage; }
    return v;
  }

  function needLogin() { if (!state.session) throw fail(401, 'login', 'Please log in first.'); }

  function mine(id) {
    needLogin();
    if (!state.store || state.store.id !== id) throw fail(404, 'not_found', 'Not found.');
    return state.store;
  }
  // The same checks as the real server (lib/menu.js).
  function putMenu(id, body) {
    var s = mine(id);
    var r = window.SMMenu.cleanMenu(body, s, 200);
    if (r.error) throw fail(400, r.error.error, r.error.message);
    s.name = r.name;
    s.categories = r.categories;
    s.updatedAt = Date.now();
    persist();
    return { store: ownerView(s) };
  }
  function findItem(s, itemId) {
    var found = null;
    s.categories.forEach(function (c) { c.items.forEach(function (i) { if (i.id === itemId) found = i; }); });
    return found;
  }
  function readAsDataUrl(blob) {
    return new Promise(function (resolve, reject) { var fr = new FileReader(); fr.onload = function () { resolve(fr.result); }; fr.onerror = function () { reject(fail(422, 'unreadable', 'We could not read that picture. Please try another one.')); }; fr.readAsDataURL(blob); });
  }
  // In the demo a picture lives only in this browser. (The QR link cannot carry it, so the menu page shows a drawn picture instead.)
  async function setPicture(id, itemId, blob) {
    var s = mine(id), it = findItem(s, itemId);
    if (!it) throw fail(404, 'not_found', 'That item is not in your menu yet.');
    if (!blob || !/^image\//.test(blob.type || '')) throw fail(415, 'type', 'Please choose a JPG, PNG or WebP picture.');
    var before = { image: it.image, color: it.color, userImage: it.userImage };
    it.image = await readAsDataUrl(blob); it.color = ''; it.userImage = true;
    if (!persist()) { it.image = before.image; it.color = before.color; it.userImage = before.userImage; throw fail(413, 'size', 'This demo has no more room in your browser for photos.'); }
    return { image: it.image, color: it.color };
  }
  function removePicture(id, itemId) {
    var s = mine(id), it = findItem(s, itemId);
    if (!it) throw fail(404, 'not_found', 'Not found.');
    it.image = ''; it.color = ''; delete it.userImage;
    persist();
    return { ok: true };
  }

  // ---- the requests the portal makes ----
  async function api(path, opts) {
    opts = opts || {};
    var method = opts.method || (opts.body !== undefined ? 'POST' : 'GET');
    await wait(120 + Math.random() * 120); // feels like a network
    var m;
    if (path === '/api/config') return { demo: { sms: true, extract: true, images: true }, instagram: false, limits: { maxPdfMB: 5, maxPdfPages: 10, maxImageMB: 2, maxImagePickMB: 25, maxTotalMB: 10, maxFiles: 5 }, defaultCountryCode: '91' };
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
    if ((m = /^\/api\/store\/([a-z0-9]+)\/menu$/.exec(path)) && method === 'PUT') return putMenu(m[1], opts.body);
    if ((m = /^\/api\/store\/([a-z0-9]+)\/items\/([a-z0-9]+)\/image$/.exec(path))) return method === 'DELETE' ? removePicture(m[1], m[2]) : setPicture(m[1], m[2], opts.raw);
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

  window.CRAVELY_MOCK = { api: api, upload: upload };
})();
