'use strict';
(() => {
  const root = document.getElementById('app');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || root).querySelector(sel);
  // The GitHub Pages demo runs without a server: static-config.js sets these and mock-api.js stands in for the backend.
  const STATIC = !!window.CRAVELY_STATIC;
  const MOCK = () => window.CRAVELY_MOCK;
  const ic = (name, size) => window.SMIcons.svg(name, size);
  const Phone = window.SMPhone;
  // Where a store's customer page lives (the real app: /m/<id>; the demo: menu.html with the menu inside the link).
  const menuUrl = (st, query) => (STATIC ? st.url.replace('#', (query ? '?' + query : '') + '#') : `/m/${st.id}${query ? '?' + query : ''}`);

  let cfg = { limits: { maxPdfMB: 5, maxPdfPages: 10, maxImageMB: 2, maxImagePickMB: 25, maxTotalMB: 10, maxFiles: 5 }, demo: {}, instagram: false };
  let me = { loggedIn: false };
  const S = { phone: '', masked: '', items: [], sent: [], job: null, store: null, startedAt: 0, replace: false };
  let pollTimer = 0;
  let tickTimer = 0;

  async function api(path, opts = {}) {
    if (STATIC) return MOCK().api(path, opts);
    const hasBody = opts.body !== undefined;
    const isForm = hasBody && opts.body instanceof FormData;
    const isRaw = opts.raw !== undefined; // a picture sent as it is
    const res = await fetch(path, {
      credentials: 'same-origin', method: opts.method || (hasBody || isRaw ? 'POST' : 'GET'),
      headers: isRaw ? { 'Content-Type': opts.raw.type || 'application/octet-stream' } : (hasBody && !isForm ? { 'Content-Type': 'application/json' } : undefined),
      body: isRaw ? opts.raw : (hasBody ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined)
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (!res.ok) { const err = new Error(data.message || 'Something went wrong. Please try again.'); err.code = data.error; err.status = res.status; throw err; }
    return data;
  }

  let toastEl = null;
  // A short message at the bottom. With { action, fn } it also has a button (used for Undo).
  function toast(msg, opts = {}) {
    if (toastEl) toastEl.remove();
    const t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    const span = document.createElement('span');
    span.textContent = msg;
    t.appendChild(span);
    if (opts.action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opts.action;
      b.onclick = () => { t.remove(); if (opts.fn) opts.fn(); };
      t.appendChild(b);
    }
    document.body.appendChild(t);
    toastEl = t;
    setTimeout(() => { if (t.isConnected) t.remove(); }, opts.ms || 2400);
  }
  function stopTimers() { clearTimeout(pollTimer); clearInterval(tickTimer); }
  function show(html, cls) { stopTimers(); root.innerHTML = `<section class="screen ${cls || ''}">${html}</section>`; window.scrollTo(0, 0); }
  const brandBar = (right) => `<div class="top"><div class="brand">${window.SMSign.logoSvg()}</div>${right || ''}</div>`;
  const loggedBar = () => brandBar(`<button class="logout" id="logout" type="button" title="Signed in as ${esc(me.phone || '')}"><span>Log out</span>${ic('logout', 18)}</button>`);
  function bindLogout() { const b = $('#logout'); if (b) b.onclick = async () => { await api('/api/auth/logout', { method: 'POST', body: {} }); me = { loggedIn: false }; S.items = []; S.sent = []; S.replace = false; S.job = null; S.store = null; landing(); }; }

  // ---- 1. landing ------------------------------------------------------------------------------
  function landing() {
    show(`<div class="top"><div class="brand brand-hero">${window.SMSign.logoSvg()}</div><span class="ver" aria-label="Version 1.1">v1.1</span></div>
      <h1>Your menu, as a reel.<br>Ready in 1 minute.</h1>
      <p>Upload a photo or PDF of your menu. We read it, make the photos, build the menu page and give you a QR code for your tables.</p>
      <ul class="points"><li><b>1</b>Log in with your mobile number</li><li><b>2</b>Upload your menu</li><li><b>3</b>Download your QR code</li></ul>
      <div class="stack"><button class="btn primary" id="start">Get started</button><small style="text-align:center">No app to install · takes about a minute</small></div>`, 'center');
    $('#start').onclick = phoneScreen;
  }

  // ---- 2. log in -------------------------------------------------------------------------------
  // The India country code is fixed in front: people type only their 10 digits. The main button sits in a bar that
  // follows the on-screen keyboard (see keyboard.js), so it is never hidden and nobody has to close the keyboard first.
  const FLAG = '<svg class="flag" viewBox="0 0 30 20" width="26" height="18" aria-hidden="true"><clipPath id="inflag"><rect width="30" height="20" rx="3"/></clipPath><g clip-path="url(#inflag)"><rect width="30" height="20" fill="#fff"/><rect width="30" height="6.7" fill="#FF9933"/><rect y="13.3" width="30" height="6.7" fill="#138808"/><circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" stroke-width=".9"/></g></svg>';

  function phoneScreen(msg) {
    show(`${brandBar()}
      <h2>Enter your mobile number</h2>
      <p class="hide-kb">We will send you a 6-digit code.</p>
      <label class="field" for="phone">Mobile number</label>
      <div class="phonebox"><span class="cc" aria-label="India, country code plus 91">${FLAG}<b>+91</b></span><input class="phonein" id="phone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="98765 43210" enterkeyhint="go" aria-label="10-digit mobile number" value="${esc(Phone.format(S.phone))}"></div>
      <p class="err" id="err">${esc(typeof msg === 'string' ? msg : '')}</p>
      <div class="actionbar"><button class="btn primary" id="send" type="button" disabled>Send code</button></div>`, 'has-bar');
    const input = $('#phone'), btn = $('#send'), err = (t) => { $('#err').textContent = t || ''; };
    const check = () => { const d = Phone.digits(input.value); btn.disabled = !Phone.valid(d); err(d.length === 10 && !Phone.valid(d) ? 'Mobile numbers in India start with 6, 7, 8 or 9.' : ''); };
    input.addEventListener('input', () => {
      const typedDigits = (input.value.slice(0, input.selectionStart || 0).match(/\d/g) || []).length;
      const d = Phone.digits(input.value);
      const f = Phone.format(d);
      input.value = f;
      const pos = Phone.caretAfter(f, Math.min(typedDigits, d.length));
      try { input.setSelectionRange(pos, pos); } catch (e) { /* not supported */ }
      S.phone = d;
      check();
    });
    const send = async () => {
      const d = Phone.digits(input.value);
      if (!Phone.valid(d)) { err(d.length < 10 ? 'Please enter all 10 digits of your mobile number.' : 'Mobile numbers in India start with 6, 7, 8 or 9.'); return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        const r = await api('/api/auth/request', { body: { phone: Phone.e164(d) } });
        S.phone = d; S.masked = r.phone;
        otpScreen(r.demoCode);
      } catch (e) { btn.textContent = 'Send code'; btn.disabled = false; err(e.message); }
    };
    btn.onclick = send;
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } };
    check();
    input.focus();
  }

  function otpScreen(demoCode) {
    show(`${brandBar()}
      <h2>Enter the code</h2>
      <p>We sent a 6-digit code to ${esc(S.masked)}.</p>
      <label class="field" for="otp">6-digit code</label>
      <input class="input otp" id="otp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" enterkeyhint="go">
      <p class="err" id="err"></p>
      <div class="row2"><button class="link-btn" id="resend" type="button" disabled>Send a new code</button><button class="link-btn" id="change" type="button">Change number</button></div>
      <div class="actionbar"><button class="btn primary" id="verify" type="button">Continue</button></div>`, 'has-bar');
    const input = $('#otp');
    // Demo only (no SMS is sent): the code is filled in for the tester, who just taps Continue. Real SMS gives no demoCode.
    if (demoCode) input.value = String(demoCode);
    input.focus();
    let wait = 30, timer = 0;
    const resend = $('#resend');
    const tick = () => { resend.textContent = wait > 0 ? `Send a new code (${wait}s)` : 'Send a new code'; resend.disabled = wait > 0; if (wait > 0) { wait -= 1; timer = setTimeout(tick, 1000); } };
    tick();
    let busy = false;
    const verify = async () => {
      if (busy) return;
      const code = input.value.replace(/\D/g, '');
      if (code.length !== 6) { $('#err').textContent = 'Please enter the 6-digit code.'; return; }
      busy = true; $('#verify').disabled = true; $('#verify').textContent = 'Checking…';
      try {
        await api('/api/auth/verify', { body: { phone: Phone.e164(S.phone), code } });
        clearTimeout(timer);
        await boot();
      } catch (e) { busy = false; $('#verify').disabled = false; $('#verify').textContent = 'Continue'; $('#err').textContent = e.message; input.select(); }
    };
    $('#verify').onclick = verify;
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); verify(); } };
    input.oninput = () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); $('#err').textContent = ''; if (input.value.length === 6) verify(); };
    resend.onclick = async () => { resend.disabled = true; try { const r = await api('/api/auth/request', { body: { phone: Phone.e164(S.phone) } }); clearTimeout(timer); otpScreen(r.demoCode); } catch (e) { $('#err').textContent = e.message; } };
    $('#change').onclick = () => { clearTimeout(timer); phoneScreen(); };
  }

  // ---- 3. upload -------------------------------------------------------------------------------
  // Phone: two buttons only (upload a photo or PDF, take a photo). Computer: a drop area.
  // Chosen files stay on this screen as cards you can tap to preview, before, during and after the upload.
  const Files = () => window.SMFiles;
  const ico = (n, z) => window.SMIcons.svg(n, z || 22);
  const previewItems = (list) => list.map((x) => ({ name: x.name, kind: x.kind, url: x.url }));
  const cardHtml = (x, i, sent) => `<li class="fc ${x.status}" data-open="${i}" tabindex="0" role="button" aria-label="Preview ${esc(x.name)}">
      <div class="thumb" ${x.kind === 'img' ? `style="background-image:url(${x.url})"` : ''}>${x.kind === 'pdf' ? 'PDF' : ''}${x.status === 'prep' ? '<i class="ed-spin"></i>' : ''}</div>
      <div class="meta"><div>${esc(x.name)}</div><small>${x.status === 'prep' ? 'Getting it ready…' : (sent ? ico('check', 14) + ' Uploaded' : (x.kind === 'pdf' ? (x.text ? 'PDF · text read · ' + Files().size(x.text.length) + ' to send' : 'PDF · only the text is read · ' + Files().size(x.file.size)) : Files().size(x.origSize) + ' → ' + Files().size(x.file.size) + ' · text only'))}</small></div>
      <span class="eye" aria-hidden="true">${ico('eye', 20)}</span>
      ${sent ? '' : `<button type="button" class="rm" data-rm="${i}" aria-label="Remove ${esc(x.name)}">${ico('x', 18)}</button>`}</li>`;
  const bindCards = (list, sent) => {
    root.querySelectorAll('[data-open]').forEach((c) => {
      const open = () => Files().preview(previewItems(list), +c.dataset.open);
      c.onclick = (e) => { if (e.target.closest('[data-rm]')) return; open(); };
      c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    });
  };

  function uploadScreen(msg, opts) {
    const L = cfg.limits;
    show(`${loggedBar()}
      <h2>${S.replace ? 'Upload a new menu' : 'Upload your menu'}</h2>
      <p>${S.replace ? 'Your QR code and link stay the same. The new menu replaces the current one, and the current one is kept as a backup. ' : 'A clear photo or a PDF of your menu. '}We read only the words and prices, never the pictures.</p>
      ${S.replace ? '<button class="newmenu" id="cancelnew" type="button" style="margin:-4px 0 12px">Cancel, keep my current menu</button>' : ''}
      <div class="tip" id="tip"><span class="tip-i">${ico('eye', 20)}</span><p><b>For the best results</b>, upload sharp, well-lit photos where every word is easy to read, or a PDF whose text you can select. Blurry, dark or glare-covered photos can make us miss items or prices.</p></div>
      ${!STATIC && cfg.demo && cfg.demo.extract ? '<p class="small demo-warn"><b>Reading is switched off.</b> This app was started without your keys, so it will make a <b>sample menu</b>, not yours. Close it and start it with <b>start-app.bat</b>.</p>' : ''}
      ${STATIC ? '<p class="small demo-note"><b>Online demo:</b> this demo does not read your photo. It always builds a sample menu so you can try the screens. The real app reads your menu.</p>' : ''}
      <label class="drop" id="drop" for="file"><span class="btn primary dropbtn">${ico('upload')}<span>Browse photo or PDF</span></span><span class="dropnote">or drag and drop it here</span></label>
      <div class="pick" id="pick">
        <button class="btn rt primary" id="pickBtn" type="button"></button>
        <button class="btn rt" id="camBtn" type="button"><span>Take a photo</span>${ico('camera')}</button>
      </div>
      <input id="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden>
      <input id="cam" type="file" accept="image/*" capture="environment" hidden>
      <p class="small hint" id="hint" style="margin:10px 0 0">Either up to ${L.maxFiles} photos or one PDF (${L.maxPdfMB} MB, ${L.maxPdfPages} pages at most). Photos are shrunk for you. Any language.</p>
      ${opts && opts.canRetry ? `<div class="retry"><p class="small" style="margin:0 0 8px">Your menu text is saved. You do not need to upload again.</p><button class="btn act" id="retry" type="button">${ico('upload', 20)}<span>Try again</span></button></div>` : ''}
      <ul class="files" id="list"></ul>
      <p class="err" id="err">${esc(typeof msg === 'string' ? msg : '')}</p>
      <div id="prog" hidden style="margin:6px 0 12px"><div class="bar"><i id="pbar"></i></div><small id="ptxt">Uploading…</small></div>
      <div class="actionbar" id="gobar" hidden><button class="btn primary" id="go" type="button" disabled>Create my menu</button></div>`, 'has-bar');
    bindLogout();
    if ($('#cancelnew')) $('#cancelnew').onclick = () => { S.replace = false; S.items = []; resultScreen(); };
    const err = (t) => { $('#err').textContent = t || ''; };
    const items = S.items;
    const rt = $('#retry');
    if (rt) rt.onclick = async () => {
      rt.disabled = true;
      try { const d = await api('/api/menu/retry', { method: 'POST', body: {} }); S.job = d.job; S.startedAt = Date.now(); progressScreen(); } catch (e) { rt.disabled = false; err(e.message || 'Please upload your menu again.'); }
    };
    const renderList = () => {
      $('#list').innerHTML = items.map((x, i) => cardHtml(x, i, false)).join('');
      bindCards(items, false);
      root.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const [x] = items.splice(+b.dataset.rm, 1); if (x && x.url) URL.revokeObjectURL(x.url); err(''); renderList(); }; });
      const busy = items.some((x) => x.status === 'prep');
      $('#go').disabled = !items.length || busy;
      $('#gobar').hidden = !items.length;
      $('#pickBtn').className = 'btn rt ' + (items.length ? '' : 'primary');
      $('#pickBtn').innerHTML = items.length ? '<span>Add more</span>' + ico('plus') : '<span>Upload photo or PDF</span>' + ico('upload');
      $('#hint').hidden = !!items.length;
      $('#drop').classList.toggle('has', !!items.length);
    };
    const add = async (list) => {
      err('');
      for (const f of Array.from(list)) {
        const k = Files().kind(f);
        if (!k) { err('We can read JPG, PNG or WebP photos and PDF files only.'); continue; }
        // one PDF OR photos, never both
        if (items.some((x) => x.kind !== k)) { err('Please upload either one PDF or up to ' + L.maxFiles + ' photos, not both.'); continue; }
        if (k === 'pdf' && items.length) { err('Please upload one PDF only. For more pages, upload photos instead.'); continue; }
        if (items.length >= L.maxFiles) { err('You can add up to ' + L.maxFiles + ' photos.'); break; }
        // a photo can start big (it is shrunk below); a PDF cannot be shrunk, so it must already fit
        if (k === 'pdf' ? f.size > L.maxPdfMB * 1048576 : f.size > L.maxImagePickMB * 1048576) { err(k === 'pdf' ? `A PDF can be up to ${L.maxPdfMB} MB (${L.maxPdfPages} pages). "${f.name}" is bigger. Please upload photos of the menu pages instead.` : `"${f.name}" is larger than ${L.maxImagePickMB} MB. Please choose a smaller photo.`); continue; }
        const x = { name: f.name, kind: k, url: URL.createObjectURL(f), origSize: f.size, file: f, status: 'prep' };
        items.push(x); renderList();
        let ready = f;
        if (k === 'img') ready = await Files().compress(f);
        else if (!STATIC) {
          // read the PDF's text here, so only the text is uploaded
          try { const t = await Files().pdfText(f, L.maxPdfPages); x.text = t.flow; x.rows = t.rows; } catch (e) {
            // the reader could not start (for example no connection to fetch it): send the PDF itself, the server can read it too
            if (e && e.code === 'read') { x.status = 'ready'; renderList(); continue; }
            if (items.includes(x)) { items.splice(items.indexOf(x), 1); URL.revokeObjectURL(x.url); renderList(); }
            err(e && e.code === 'pages' ? `This PDF has ${e.pages} pages. Please upload a PDF of up to ${L.maxPdfPages} pages, or photos of the menu pages.`
              : 'This PDF is a scan (a picture of a page) or its text cannot be read. Please upload photos of the pages instead.');
            continue;
          }
        }
        if (!items.includes(x)) continue; // removed while it was being prepared
        if (ready.size > (k === 'pdf' ? L.maxPdfMB : L.maxImageMB) * 1048576) { items.splice(items.indexOf(x), 1); URL.revokeObjectURL(x.url); err(`"${f.name}" is too large. Please choose a smaller one.`); renderList(); continue; }
        x.file = ready; x.status = 'ready';
        if (items.reduce((a, y) => a + y.file.size, 0) > L.maxTotalMB * 1048576) { items.splice(items.indexOf(x), 1); URL.revokeObjectURL(x.url); err(`The files are too large together (limit ${L.maxTotalMB} MB).`); }
        renderList();
      }
    };
    $('#file').onchange = (e) => { add(e.target.files); e.target.value = ''; };
    $('#cam').onchange = (e) => { add(e.target.files); e.target.value = ''; };
    $('#pickBtn').onclick = () => $('#file').click();
    $('#camBtn').onclick = () => $('#cam').click();
    const drop = $('#drop');
    ['dragenter', 'dragover'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((n) => drop.addEventListener(n, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => add(e.dataTransfer.files));
    renderList();

    const sent = () => { items.forEach((x) => { x.status = 'sent'; }); S.sent = items.slice(); S.items = []; };
    $('#go').onclick = () => {
      const files = items.filter((x) => !x.text).map((x) => x.file);
      const pdfItem = items.find((x) => x.text) || {};
      const pdfTextToSend = pdfItem.text || '';
      $('#go').disabled = true; $('#prog').hidden = false; err('');
      $('#list').innerHTML = items.map((x, i) => cardHtml(x, i, false)).join(''); bindCards(items, false);
      if (STATIC) {
        MOCK().upload(files, (f) => { $('#pbar').style.width = Math.round(f * 100) + '%'; })
          .then((data) => { sent(); S.job = data.job; S.startedAt = Date.now() - (data.job.elapsedMs || 0); progressScreen(); })
          .catch((e) => { $('#prog').hidden = true; $('#go').disabled = false; err(e.message); });
        return;
      }
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f, f.name));
      if (S.replace) fd.append('replace', '1');
      if (pdfTextToSend) { fd.append('text', pdfTextToSend); if (pdfItem.rows) fd.append('rows', pdfItem.rows); }
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/menu');
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) { $('#pbar').style.width = Math.round((e.loaded / e.total) * 100) + '%'; } };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch (x) { /* ignore */ }
        if (xhr.status === 202) { sent(); S.job = data.job; S.startedAt = Date.now() - (data.job.elapsedMs || 0); progressScreen(); return; }
        if (xhr.status === 401) { me = { loggedIn: false }; phoneScreen('Please log in again.'); return; }
        $('#prog').hidden = true; $('#go').disabled = false; err(data.message || 'The upload did not work. Please try again.');
      };
      xhr.onerror = () => { $('#prog').hidden = true; $('#go').disabled = false; err('We could not reach the server. Please check your internet and try again.'); };
      xhr.send(fd);
    };
  }

  // ---- 4. making the menu ----------------------------------------------------------------------
  const clock = (ms) => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  function progressScreen() {
    show(`${loggedBar()}
      <h2>Creating your menu</h2>
      <p>This takes about a minute. Please keep this page open. <span class="timer" id="clock">00:00</span></p>
      <div class="bar"><i id="pbar"></i></div>
      <ul class="steps" id="steps"></ul>
      ${S.sent.length ? `<h3 class="small-h">Your ${S.sent.length > 1 ? 'files' : 'file'}</h3><ul class="files" id="sentlist">${S.sent.map((x, i) => cardHtml(x, i, true)).join('')}</ul>` : ''}
      <p class="err" id="err"></p>`);
    bindLogout();
    if (S.sent.length) bindCards(S.sent, true);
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
      if (r.job.step === 'error') { S.startedAt = 0; S.items = S.sent.map((x) => ({ ...x, status: 'ready' })); S.sent = []; uploadScreen(r.job.error, { canRetry: !!r.job.canRetry }); return; }
      const bar = $('#pbar'), steps = $('#steps');
      if (bar && steps) { bar.style.width = r.job.percent + '%'; steps.innerHTML = stepsHtml(r.job); }
      if (r.job.storeId && r.store) { S.replace = false; resultScreen(); return; }
      pollTimer = setTimeout(poll, 900);
    } catch (e) {
      if (e.status === 401) { phoneScreen('Please log in again.'); return; }
      if (e.status === 404) {
        // the server was restarted while this menu was being made: see what was saved, never wait forever
        try {
          const m = await api('/api/me');
          me = m; S.store = m.store;
          if (m.store) { S.job = m.job; return resultScreen(); }
          S.items = S.sent.map((x) => ({ ...x, status: 'ready' })); S.sent = [];
          return uploadScreen('That was interrupted. Please press Create my menu to try again.', { canRetry: !!m.canRetry });
        } catch (x) { /* fall through to try again */ }
      }
      pollTimer = setTimeout(poll, 2000);
    }
  }

  // ---- 5. result: the QR sign, and what to do with it ---------------------------------------------
  // A small notice only when the check found lines we could not place or items we are not sure about.
  function reviewChip(st) {
    const r = st.review;
    const n = r ? (r.missed || []).length + (r.doubtful || []).length + ((r.notes || []).length ? 1 : 0) : 0;
    return n ? `<button class="chk" id="chk" type="button"><span>Please check ${n} ${n === 1 ? 'thing' : 'things'} from your menu</span>${ic('eye', 20)}</button>` : '';
  }

  function resultScreen() {
    const st = S.store;
    const j = S.job;
    const secs = j && j.elapsedMs ? Math.round(j.elapsedMs / 1000) : 0;
    lastSignUrl = '';
    show(`${loggedBar()}
      <h2>Your menu is ready</h2>
      <p>${secs > 1 ? `Created in ${secs} seconds. ` : ''}Print the QR sign and put it where your customers sit.</p>
      <div class="card"><div class="sign" id="sign" role="img" aria-label="Your QR sign for ${esc(st.name)}"></div></div>
      ${reviewChip(st)}
      <div class="actions">
        <div class="pair">
          <button class="btn act primary" id="dl" type="button">${ic('download', 22)}<span>Download QR</span></button>
          <button class="btn act" id="shareqr" type="button">${ic('share', 22)}<span>Share QR</span></button>
        </div>
        <div class="pair">
          <a class="btn act" id="open" href="${esc(menuUrl(st))}" target="_blank" rel="noopener">${ic('external', 22)}<span>Open my menu</span></a>
          <button class="btn act" id="edit" type="button">${ic('edit', 22)}<span>Edit my menu</span></button>
        </div>
        <button class="newmenu" id="newmenu" type="button">Upload a new menu</button>
      </div>
      </div>`);
    bindLogout();
    renderSign(st);
    prepareShareFile(st);
    $('#dl').onclick = async () => {
      const b = $('#dl');
      b.disabled = true; b.lastElementChild.textContent = 'Preparing…';
      try { await window.SMSign.download(S.store.url, S.store.name); toast('Your QR sign is downloading'); } catch (e) { toast('We could not make the picture. Please try again.'); }
      b.disabled = false; b.lastElementChild.textContent = 'Download QR';
    };
    $('#shareqr').onclick = shareQr;
    $('#edit').onclick = openEditor;
    $('#newmenu').onclick = () => {
      if (!window.confirm('Upload a new menu?\n\nYour QR code and link stay the same. The new menu replaces the current one, and your current menu is saved as a backup.')) return;
      S.replace = true; S.items = []; S.sent = []; stopTimers(); uploadScreen('');
    };
    if ($('#chk')) $('#chk').onclick = openEditor;
    watchJob();
  }

  const shareMessage = (st) => `Hey! A new way to explore our menu. Try it out 👇\n${st.url}`;

  // The picture is made ahead of time (as soon as the sign is shown) so that tapping Share can open the phone's share
  // sheet at once. Phones only allow sharing straight after a tap; waiting for the picture first can make them refuse.
  const pngCache = { url: '', file: null, pending: null, tries: 0 };
  function prepareShareFile(st) {
    if (pngCache.url === st.url && (pngCache.file || pngCache.pending)) return;
    if (pngCache.url !== st.url) pngCache.tries = 0;
    pngCache.url = st.url; pngCache.file = null;
    const name = st.name, url = st.url;
    pngCache.pending = window.SMSign.pngBlob(url).then((blob) => {
      if (pngCache.url === url) pngCache.file = new File([blob], window.SMSign.fileName(name), { type: 'image/png' });
    }).catch(() => {
      // try again a moment later (up to 3 times) rather than leaving Share without a picture
      if (pngCache.url === url && ++pngCache.tries < 4) setTimeout(() => { if (pngCache.url === url && !pngCache.file && !pngCache.pending) prepareShareFile(st); }, 700);
    }).finally(() => { pngCache.pending = null; });
  }

  // Shares the QR picture with a friendly message and the menu link.
  //  - On a phone (secure https page) this opens the phone's own share sheet: WhatsApp, Instagram, Facebook, Telegram, Messages,
  //    Gmail and every other app the owner has. We cannot list those apps ourselves; the phone does.
  //  - Where the phone cannot (a page opened over plain http, an old browser, a computer) our own sheet is shown instead,
  //    with the main apps and a copy button.
  function shareQr() {
    const st = S.store;
    const text = shareMessage(st);
    // 1) everything that needs the tap happens right here, before any waiting
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {}); } catch (e) { /* ignore */ }
    const file = pngCache.url === st.url ? pngCache.file : null;
    const canFiles = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    if (navigator.share && canFiles) {
      navigator.share({ files: [file], text }).catch((e) => { if (e && e.name !== 'AbortError') openShareSheet(st, text); });
      toast('Message copied. If the caption box is empty, tap it and paste.', { ms: 6000 });
      return;
    }
    if (navigator.share && !file) {
      // picture not ready yet (slow phone): share the message and link now, the picture next time
      prepareShareFile(st);
      navigator.share({ text }).catch((e) => { if (e && e.name !== 'AbortError') openShareSheet(st, text); });
      return;
    }
    if (navigator.share) { navigator.share({ text }).catch((e) => { if (e && e.name !== 'AbortError') openShareSheet(st, text); }); return; }
    openShareSheet(st, text);
  }

  function openShareSheet(st, text) {
    const enc = encodeURIComponent;
    const intro = text.replace(st.url, '').trim();
    const apps = [
      ['WhatsApp', 'whatsapp', '', 'https://wa.me/?text=' + enc(text)],
      ['Instagram', 'instagram', '', ''],
      ['Facebook', 'facebook', '', 'https://www.facebook.com/sharer/sharer.php?u=' + enc(st.url)],
      ['Telegram', 'telegram', '', 'https://t.me/share/url?url=' + enc(st.url) + '&text=' + enc(intro)],
      ['X', 'x', '', 'https://twitter.com/intent/tweet?text=' + enc(intro) + '&url=' + enc(st.url)],
      ['Messages', 'messages', '', 'sms:?&body=' + enc(text)],
      ['Email', 'email', '', 'mailto:?subject=' + enc(st.name) + '&body=' + enc(text)]
    ];
    const el = document.createElement('div');
    el.className = 'shs'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Share your menu');
    el.innerHTML = `<div class="shs-bg" data-close></div><div class="shs-card">
      <div class="shs-top"><strong>Share your menu</strong><button type="button" class="shs-x" data-close aria-label="Close">${ic('x', 20)}</button></div>
      <div class="shs-grid">${apps.map((a, i) => `<a class="shs-app" data-app="${i}" ${a[3] ? `href="${a[3]}" target="_blank" rel="noopener"` : 'href="#"'}><i style="background:${window.SMBrands.bg(a[1])}">${window.SMBrands.svg(a[1], 28)}</i><span>${a[0]}</span></a>`).join('')}</div>
      <button type="button" class="btn act" id="shsCopy">${ic('copy', 20)}<span>Copy message and link</span></button>
      <button type="button" class="btn act primary" id="shsPic">${ic('download', 20)}<span>Save the QR picture</span></button>
      <p class="small shs-note">${window.isSecureContext ? 'For Instagram: save the picture, then add it to your story or post.' : 'This test address is not secure (https), so phones will not send the picture from here, only the message. Save the picture and attach it, or open the https version of the app.'}</p></div>`;
    document.body.appendChild(el);
    const close = () => el.remove();
    el.querySelectorAll('[data-close]').forEach((x) => { x.onclick = close; });
    el.querySelector('#shsCopy').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Message copied.'); } catch (e) { window.prompt('Copy this message', text); } };
    const save = async () => { try { await window.SMSign.download(st.url, st.name); toast('Picture saved. Now add it in the app you want.'); } catch (e) { toast('We could not make the picture. Please try again.'); } };
    el.querySelector('#shsPic').onclick = save;
    el.querySelector('[data-app="1"]').onclick = (e) => { e.preventDefault(); save(); };
  }

  function openEditor() {
    stopTimers();
    window.SMEditor.open({
      store: S.store, show, esc, toast,
      api: (path, opts) => api(path, opts),
      thumb: (it, cat) => (STATIC && it.image === 'd' ? window.SMDemo.demoSvgUri(it.title, cat) : it.image),
      onClose: (store) => { S.store = store; resultScreen(); }
    });
  }

  // The QR sign is drawn in the browser from the menu link (nothing is stored). In the real app the link never
  // changes, so it is drawn once; in the browser-only demo the link holds the whole menu, so it is redrawn after edits.
  let lastSignUrl = '';
  function renderSign(st) {
    const box = $('#sign');
    if (!box || lastSignUrl === st.url) return;
    lastSignUrl = st.url;
    box.innerHTML = window.SMSign.svgFor(st.url);
    prepareShareFile(st);
  }

  // Photos keep arriving after the QR sign is ready. Nothing is shown for that: the owner's store is simply kept up to date
  // here, so the editor shows each photo as soon as it exists.
  async function watchJob() {
    if (!S.job || S.job.step === 'done') return;
    const tick = async () => {
      if (!$('#dl')) return; // left this screen
      try {
        const r = await api('/api/jobs/' + S.job.id);
        S.job = r.job;
        if (r.store) { S.store = r.store; prepareShareFile(S.store); }
        if (r.job.step === 'done' || r.job.step === 'error') return;
      } catch (e) { /* try again */ }
      pollTimer = setTimeout(tick, 1500);
    };
    tick();
  }

  // ---- start -------------------------------------------------------------------------------------
  async function boot() {
    if (window.SMKeyboard) window.SMKeyboard.watch();
    try { cfg = await api('/api/config'); } catch (e) { /* keep defaults */ }
    try { me = await api('/api/me'); } catch (e) { me = { loggedIn: false }; }
    if (!me.loggedIn) {
      return landing(); // the landing page is always the first thing a visitor sees
    }
    S.store = me.store;
    S.job = me.job;
    if (me.job && me.job.step !== 'done' && me.job.step !== 'error' && !me.job.storeId) { S.startedAt = Date.now() - me.job.elapsedMs; return progressScreen(); }
    if (me.store) return resultScreen();
    return uploadScreen('', { canRetry: !!me.canRetry });
  }

  boot();
})();
