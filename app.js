'use strict';
(() => {
  const root = document.getElementById('app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || root).querySelector(sel);
  // The GitHub Pages demo runs without a server: static-config.js sets these and mock-api.js stands in for the backend.
  const STATIC = !!window.CRAVELY_STATIC;
  const BRAND = window.BRAND || 'Cravely';
  const MOCK = () => window.CRAVELY_MOCK;
  // Where a store's customer page lives (the real app: /m/<id>; the demo: menu.html with the menu inside the link).
  const menuUrl = (st, query) => (STATIC ? st.url.replace('#', (query ? '?' + query : '') + '#') : `/m/${st.id}${query ? '?' + query : ''}`);

  let cfg = { limits: { maxFileMB: 10, maxTotalMB: 20, maxFiles: 5 }, demo: {}, instagram: false };
  let me = { loggedIn: false };
  const S = { phone: '', masked: '', files: [], job: null, store: null, startedAt: 0 };
  let pollTimer = 0;
  let tickTimer = 0;

  async function api(path, opts = {}) {
    if (STATIC) return MOCK().api(path, opts);
    const hasBody = opts.body !== undefined;
    const isForm = hasBody && opts.body instanceof FormData;
    const res = await fetch(path, {
      credentials: 'same-origin', method: opts.method || (hasBody ? 'POST' : 'GET'),
      headers: hasBody && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: hasBody ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (!res.ok) { const err = new Error(data.message || 'Something went wrong. Please try again.'); err.code = data.error; err.status = res.status; throw err; }
    return data;
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }
  function stopTimers() { clearTimeout(pollTimer); clearInterval(tickTimer); }
  function show(html, cls) { stopTimers(); root.innerHTML = `<section class="screen ${cls || ''}">${html}</section>`; window.scrollTo(0, 0); }
  const brandBar = (right) => `<div class="top"><div class="brand">${esc(BRAND)}</div>${right || ''}</div>`;
  const loggedBar = () => brandBar(`<button class="link-btn" id="logout">${esc(me.phone || '')} · Log out</button>`);
  function bindLogout() { const b = $('#logout'); if (b) b.onclick = async () => { await api('/api/auth/logout', { method: 'POST', body: {} }); me = { loggedIn: false }; S.files = []; S.job = null; S.store = null; landing(); }; }

  // ---- 1. landing ------------------------------------------------------------------------------
  function landing() {
    show(`${brandBar()}
      <h1>Your menu, as a reel.<br>Ready in 1 minute.</h1>
      <p>Upload a photo or PDF of your menu. We read it, make the photos, build the menu page and give you a QR code for your tables.</p>
      <ul class="points"><li><b>1</b>Log in with your mobile number</li><li><b>2</b>Upload your menu</li><li><b>3</b>Download your QR code</li></ul>
      <div class="stack"><button class="btn primary" id="start">Get started</button><small style="text-align:center">No app to install · takes about a minute</small></div>`, 'center');
    $('#start').onclick = phoneScreen;
  }

  // ---- 2. log in -------------------------------------------------------------------------------
  function phoneScreen(msg) {
    show(`${brandBar()}
      <h2>Enter your mobile number</h2>
      <p>We will send you a 6-digit code.</p>
      <label class="field" for="phone">Mobile number</label>
      <input class="input" id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="98765 43210" value="${esc(S.phone)}">
      <p class="small" style="margin:8px 0 0">Indian numbers: just the 10 digits. Other countries: start with + and the country code.</p>
      <p class="err" id="err">${esc(typeof msg === 'string' ? msg : '')}</p>
      <div class="stack" style="margin-top:12px">
        <button class="btn primary" id="send">Send code</button>
        <div class="or">or</div>
        <button class="btn" id="insta" disabled>Continue with Instagram · coming soon</button>
      </div>`);
    const input = $('#phone');
    input.focus();
    const send = async () => {
      const btn = $('#send');
      S.phone = input.value.trim();
      if (!S.phone) { $('#err').textContent = 'Please enter your mobile number.'; return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        const r = await api('/api/auth/request', { body: { phone: S.phone } });
        S.masked = r.phone;
        otpScreen(r.demoCode);
      } catch (e) { btn.disabled = false; btn.textContent = 'Send code'; $('#err').textContent = e.message; }
    };
    $('#send').onclick = send;
    input.onkeydown = (e) => { if (e.key === 'Enter') send(); };
  }

  function otpScreen(demoCode) {
    show(`${brandBar()}
      <h2>Enter the code</h2>
      <p>We sent a 6-digit code to ${esc(S.masked)}.</p>
      ${demoCode ? `<div class="note"><b>Demo mode:</b> no SMS is sent. Your code is <b>${esc(demoCode)}</b>.</div>` : ''}
      <label class="field" for="otp">6-digit code</label>
      <input class="input otp" id="otp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••">
      <p class="err" id="err"></p>
      <div class="stack" style="margin-top:12px">
        <button class="btn primary" id="verify">Continue</button>
        <button class="btn" id="resend" disabled>Send a new code</button>
        <button class="link-btn" id="change">Use a different number</button>
      </div>`);
    const input = $('#otp');
    input.focus();
    let wait = 30;
    const resend = $('#resend');
    const tick = () => { resend.textContent = wait > 0 ? `Send a new code (${wait}s)` : 'Send a new code'; resend.disabled = wait > 0; if (wait > 0) { wait -= 1; setTimeout(tick, 1000); } };
    tick();
    let busy = false;
    const verify = async () => {
      if (busy) return;
      const code = input.value.replace(/\D/g, '');
      if (code.length !== 6) { $('#err').textContent = 'Please enter the 6-digit code.'; return; }
      busy = true; $('#verify').disabled = true; $('#verify').textContent = 'Checking…';
      try {
        await api('/api/auth/verify', { body: { phone: S.phone, code } });
        await boot();
      } catch (e) { busy = false; $('#verify').disabled = false; $('#verify').textContent = 'Continue'; $('#err').textContent = e.message; input.select(); }
    };
    $('#verify').onclick = verify;
    input.oninput = () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) verify(); };
    resend.onclick = async () => { resend.disabled = true; try { const r = await api('/api/auth/request', { body: { phone: S.phone } }); otpScreen(r.demoCode); } catch (e) { $('#err').textContent = e.message; } };
    $('#change').onclick = () => phoneScreen();
  }

  // ---- 3. upload -------------------------------------------------------------------------------
  const kind = (f) => (f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? 'pdf' : (/^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name) ? 'img' : null));
  const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  function uploadScreen(msg) {
    const L = cfg.limits;
    show(`${loggedBar()}
      <h2>Upload your menu</h2>
      <p>A clear photo or a PDF of your menu. We do the rest.</p>
      <label class="drop" id="drop" for="file"><strong>Choose a photo or PDF</strong><span>or drag and drop it here</span></label>
      <input id="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden>
      <input id="cam" type="file" accept="image/*" capture="environment" hidden>
      <button class="btn" id="camBtn" type="button" style="margin-top:12px">Take a photo</button>
      <p class="small" style="margin:10px 0 0">JPG, PNG, WebP or one PDF · up to ${L.maxFileMB} MB each · up to ${L.maxFiles} photos</p>
      <ul class="files" id="list"></ul>
      <p class="err" id="err">${esc(typeof msg === 'string' ? msg : '')}</p>
      <div id="prog" hidden style="margin:6px 0 12px"><div class="bar"><i id="pbar"></i></div><small id="ptxt">Uploading…</small></div>
      <div style="margin-top:auto;padding-top:12px"><button class="btn primary" id="go" disabled>Create my menu</button></div>`);
    bindLogout();
    const err = (t) => { $('#err').textContent = t || ''; };
    const renderList = () => {
      $('#list').innerHTML = S.files.map((f, i) => `<li><div class="thumb" data-i="${i}">${kind(f) === 'pdf' ? 'PDF' : ''}</div><div class="meta"><div>${esc(f.name)}</div><small>${fmtSize(f.size)}</small></div><button type="button" data-rm="${i}" aria-label="Remove ${esc(f.name)}">✕</button></li>`).join('');
      S.files.forEach((f, i) => { if (kind(f) === 'img') { const t = $(`.thumb[data-i="${i}"]`); if (t) t.style.backgroundImage = `url(${URL.createObjectURL(f)})`; } });
      root.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { S.files.splice(+b.dataset.rm, 1); err(''); renderList(); }; });
      $('#go').disabled = !S.files.length;
    };
    const add = async (list) => {
      err('');
      for (const f of Array.from(list)) {
        const k = kind(f);
        if (!k) { err('We can read JPG, PNG or WebP photos and PDF files only.'); continue; }
        if (k === 'pdf' && (S.files.length || list.length > 1)) { err('Please upload either one PDF or up to ' + L.maxFiles + ' photos, not both.'); continue; }
        if (S.files.some((x) => kind(x) === 'pdf')) { err('Please upload either one PDF or up to ' + L.maxFiles + ' photos, not both.'); continue; }
        if (S.files.length >= L.maxFiles) { err('You can add up to ' + L.maxFiles + ' files.'); break; }
        const ready = k === 'img' ? await shrink(f) : f;
        if (ready.size > L.maxFileMB * 1048576) { err(`"${f.name}" is larger than ${L.maxFileMB} MB. Please choose a smaller file.`); continue; }
        S.files.push(ready);
      }
      if (S.files.reduce((a, f) => a + f.size, 0) > L.maxTotalMB * 1048576) { S.files.pop(); err(`The files are too large together (limit ${L.maxTotalMB} MB).`); }
      renderList();
    };
    $('#file').onchange = (e) => { add(e.target.files); e.target.value = ''; };
    $('#cam').onchange = (e) => { add(e.target.files); e.target.value = ''; };
    $('#camBtn').onclick = () => $('#cam').click();
    const drop = $('#drop');
    ['dragenter', 'dragover'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => add(e.dataTransfer.files));
    renderList();

    $('#go').onclick = () => {
      if (STATIC) {
        $('#go').disabled = true; $('#prog').hidden = false; err('');
        MOCK().upload(S.files, (f) => { $('#pbar').style.width = Math.round(f * 100) + '%'; })
          .then((data) => { S.files = []; S.job = data.job; S.startedAt = Date.now() - (data.job.elapsedMs || 0); progressScreen(); })
          .catch((e) => { $('#prog').hidden = true; $('#go').disabled = false; err(e.message); });
        return;
      }
      const fd = new FormData();
      S.files.forEach((f) => fd.append('files', f, f.name));
      $('#go').disabled = true; $('#prog').hidden = false; err('');
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/menu');
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) { $('#pbar').style.width = Math.round((e.loaded / e.total) * 100) + '%'; } };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch (x) { /* ignore */ }
        if (xhr.status === 202) { S.files = []; S.job = data.job; S.startedAt = Date.now() - (data.job.elapsedMs || 0); progressScreen(); return; }
        if (xhr.status === 401) { me = { loggedIn: false }; phoneScreen('Please log in again.'); return; }
        $('#prog').hidden = true; $('#go').disabled = false; err(data.message || 'The upload did not work. Please try again.');
      };
      xhr.onerror = () => { $('#prog').hidden = true; $('#go').disabled = false; err('We could not reach the server. Please check your internet and try again.'); };
      xhr.send(fd);
    };
  }

  // Phone photos are large; shrinking them first makes the upload and the reading much faster.
  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file);
      const max = 2200;
      const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
      if (s === 1 && file.size < 2500000) return file;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
      return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch (e) { return file; }
  }

  // ---- 4. making the menu ----------------------------------------------------------------------
  const clock = (ms) => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  function progressScreen() {
    show(`${loggedBar()}
      <h2>Creating your menu</h2>
      <p>This takes about a minute. Please keep this page open. <span class="timer" id="clock">00:00</span></p>
      <div class="bar"><i id="pbar"></i></div>
      <ul class="steps" id="steps"></ul>
      <p class="err" id="err"></p>`);
    bindLogout();
    tickTimer = setInterval(() => { const c = $('#clock'); if (c) c.textContent = clock(Date.now() - S.startedAt); }, 500);
    poll();
  }

  function stepsHtml(j) {
    const idx = { reading: 0, organizing: 1, images: 3, done: 4 }[j.step] ?? 0;
    const rows = [
      ['Reading your menu', 0],
      ['Organising categories and prices', 1],
      ['Building your menu page and QR code', 2],
      [`Making photos for your items${j.imagesTotal ? ` (${j.imagesDone}/${j.imagesTotal})` : ''}`, 3]
    ];
    return rows.map(([label, i]) => {
      const done = idx > i || (i === 2 && j.storeId);
      const on = !done && (idx === i || (i === 2 && idx === 1));
      return `<li class="${done ? 'done' : on ? 'on' : ''}"><span class="dot">${done ? '✓' : ''}</span>${esc(label)}</li>`;
    }).join('');
  }

  async function poll() {
    if (!S.job) return;
    try {
      const r = await api('/api/jobs/' + S.job.id);
      S.job = r.job;
      if (r.store) S.store = r.store;
      if (r.job.step === 'error') { S.startedAt = 0; uploadScreen(r.job.error); return; }
      const bar = $('#pbar'), steps = $('#steps');
      if (bar && steps) { bar.style.width = r.job.percent + '%'; steps.innerHTML = stepsHtml(r.job); }
      if (r.job.storeId && r.store) { resultScreen(); return; }
      pollTimer = setTimeout(poll, 900);
    } catch (e) {
      if (e.status === 401) { phoneScreen('Please log in again.'); return; }
      pollTimer = setTimeout(poll, 2000);
    }
  }

  // ---- 5. result: QR code, preview, quick fixes --------------------------------------------------
  function resultScreen() {
    const st = S.store;
    const j = S.job;
    const secs = j && j.elapsedMs ? Math.round(j.elapsedMs / 1000) : 0;
    lastQrUrl = '';
    show(`${loggedBar()}
      <h2>Your menu is ready</h2>
      <p>${secs > 1 ? `Created in ${secs} seconds. ` : ''}Print the QR code and put it where your customers sit.</p>
      ${STATIC ? '<div class="note"><b>Demo:</b> this is a sample menu, not read from your file, and everything stays in your browser. The real app reads your file with AI and keeps your menu on a server. In this demo the QR code contains the whole menu, so it changes when you edit; in the real app it never changes.</div>' : (st.demo ? '<div class="note"><b>Demo mode:</b> this is a sample menu, not read from your file (no AI key is set on the server yet).</div>' : '')}
      <div class="result">
        <div class="card" style="text-align:center">
          <img class="qr" id="qr" alt="QR code for ${esc(st.name)}" src="${STATIC ? 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' : `/api/store/${st.id}/qr.png?size=640`}">
          <div class="stack">
            <a class="btn primary" id="dlpng" href="${STATIC ? '#' : `/api/store/${st.id}/qr.png?size=1500`}" download>Download QR code (PNG)</a>
            <a class="btn" id="dlsvg" href="${STATIC ? '#' : `/api/store/${st.id}/qr.svg`}" download>Download QR code (SVG)</a>
          </div>
          <div class="linkbox"><input class="input sm" id="url" readonly value="${esc(st.url)}"><button class="btn small" id="copy">Copy</button></div>
          <a id="open" href="${esc(menuUrl(st))}" target="_blank" rel="noopener">Open my menu</a>
        </div>
        <div class="stack">
          <div class="phone"><iframe id="preview" title="Preview of your menu" src="${esc(menuUrl(st, 'hint=0'))}"></iframe></div>
          <div class="banner" id="banner" hidden><span id="btxt"></span><div class="bar"><i id="pbar2"></i></div></div>
          <div class="card">
            <details>
              <summary>Check your items</summary>
              <p class="small" style="margin:8px 0 14px">Fix any name or price. Changes are saved as you go. You can edit everything in detail later.</p>
              <label class="field" for="sname">Store name</label>
              <input class="input sm" id="sname" maxlength="60" value="${esc(st.name)}">
              <div id="items"></div>
              <span class="saved" id="saved">Saved ✓</span>
            </details>
          </div>
          <p class="small">Later you will be able to log in here to change colours, photos, and more.</p>
        </div>
      </div>`, 'wide');
    bindLogout();
    renderItems();
    $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(S.store.url); toast('Link copied'); } catch (e) { $('#url').select(); } };
    if (STATIC) fillQr(st);
    const flash = () => { const s = $('#saved'); s.classList.add('show'); setTimeout(() => s.classList.remove('show'), 1400); };
    let reloadT = 0;
    const reloadPreview = () => { clearTimeout(reloadT); reloadT = setTimeout(() => { const f = $('#preview'); if (f) f.src = menuUrl(S.store, 'hint=0&r=' + Date.now()); }, 500); };
    const patch = async (body) => { try { const r = await api('/api/store/' + st.id, { method: 'PATCH', body }); S.store = r.store; refreshLinks(); flash(); reloadPreview(); return r; } catch (e) { toast(e.message); } };
    $('#sname').onchange = (e) => patch({ name: e.target.value });
    $('#items').addEventListener('change', (e) => {
      const el = e.target.closest('[data-f]');
      if (el) patch({ items: [{ id: el.dataset.id, [el.dataset.f]: el.value }] });
    });
    $('#items').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-del]');
      if (!b || !confirm('Remove this item from your menu?')) return;
      const r = await patch({ items: [{ id: b.dataset.del, delete: true }] });
      if (r) renderItems();
    });
    watchJob();
  }

  // Demo only: draw the QR code in the browser (the real app serves it from the server).
  let lastQrUrl = '';
  function fillQr(st) {
    const q = $('#qr');
    if (!q || lastQrUrl === st.url) return;
    lastQrUrl = st.url;
    q.src = MOCK().qrPng(st.url, 640);
    const png = $('#dlpng'); if (png) { png.href = MOCK().qrPng(st.url, 1500); png.download = 'scrollmymenu-qr.png'; }
    const svg = $('#dlsvg'); if (svg) { svg.href = MOCK().qrSvgUri(st.url); svg.download = 'scrollmymenu-qr.svg'; }
  }
  function refreshLinks() {
    const cur = S.store;
    const u = $('#url'), o = $('#open');
    if (!cur || !u) return;
    if (u.value !== cur.url) u.value = cur.url;
    if (o) o.href = menuUrl(cur);
    if (STATIC) fillQr(cur);
  }

  function renderItems() {
    const el = $('#items');
    if (!el) return;
    el.innerHTML = S.store.categories.map((c) => `<div class="cat">${esc(c.name)}</div>` + c.items.map((it) => `<div class="item">
      <input class="input sm" data-f="title" data-id="${it.id}" value="${esc(it.title)}" maxlength="80" aria-label="Item name">
      <input class="input sm" data-f="price" data-id="${it.id}" value="${esc(it.price)}" maxlength="40" placeholder="Price" aria-label="Price">
      <button type="button" data-del="${it.id}" aria-label="Remove ${esc(it.title)}">✕</button>
      <input class="input sm sub" data-f="subtext" data-id="${it.id}" value="${esc(it.subtext)}" maxlength="140" placeholder="Short description (optional)" aria-label="Description"></div>`).join('')).join('');
  }

  // Photos keep arriving after the QR code is ready; show progress and refresh the preview as they do.
  async function watchJob() {
    if (!S.job || S.job.step === 'done') return;
    let lastShown = 0;
    const tick = async () => {
      if (!$('#banner')) return;
      try {
        const r = await api('/api/jobs/' + S.job.id);
        S.job = r.job;
        if (r.store) { S.store = r.store; refreshLinks(); }
        const ban = $('#banner');
        if (r.job.step === 'done' || r.job.step === 'error') {
          ban.hidden = true;
          const f = $('#preview'); if (f) f.src = menuUrl(S.store, 'hint=0&r=' + Date.now());
          return;
        }
        ban.hidden = false;
        $('#btxt').textContent = `Making photos… ${r.job.imagesDone} / ${r.job.imagesTotal}`;
        $('#pbar2').style.width = Math.round((r.job.imagesDone / Math.max(1, r.job.imagesTotal)) * 100) + '%';
        if (r.job.imagesDone - lastShown >= 8) { lastShown = r.job.imagesDone; const f = $('#preview'); if (f) f.src = menuUrl(S.store, 'hint=0&r=' + Date.now()); }
      } catch (e) { /* try again */ }
      pollTimer = setTimeout(tick, 1200);
    };
    tick();
  }

  // ---- start -------------------------------------------------------------------------------------
  async function boot() {
    try { cfg = await api('/api/config'); } catch (e) { /* keep defaults */ }
    try { me = await api('/api/me'); } catch (e) { me = { loggedIn: false }; }
    if (!me.loggedIn) {
      const fromAd = /[?&](start=1|utm_)/.test(location.search);
      return fromAd ? phoneScreen() : landing();
    }
    S.store = me.store;
    S.job = me.job;
    if (me.job && me.job.step !== 'done' && me.job.step !== 'error' && !me.job.storeId) { S.startedAt = Date.now() - me.job.elapsedMs; return progressScreen(); }
    if (me.store) return resultScreen();
    return uploadScreen();
  }

  boot();
})();
