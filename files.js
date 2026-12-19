'use strict';
// Helpers for the upload screen: what kind of file it is, making photos small for text reading, and the full-screen preview.
(function (root) {
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function kind(f) {
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return 'pdf';
    if (/^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name)) return 'img';
    return null;
  }
  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  // Only the letters matter: grey, stretched contrast, at most 1600 px on the long side, small JPEG.
  // (The server does the same again, so this is about a fast upload on a slow phone connection.)
  async function compress(file) {
    try {
      var bmp = await createImageBitmap(file);
      var s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
      var x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(bmp, 0, 0, c.width, c.height);
      if (bmp.close) bmp.close();
      var img = x.getImageData(0, 0, c.width, c.height), d = img.data, n = d.length / 4, hist = new Uint32Array(256), i, g;
      for (i = 0; i < d.length; i += 4) { g = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0; d[i] = g; hist[g]++; }
      var lo = 0, hi = 255, acc = 0;
      for (i = 0; i < 256; i++) { acc += hist[i]; if (acc > n * 0.02) { lo = i; break; } }
      acc = 0;
      for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc > n * 0.02) { hi = i; break; } }
      var span = Math.max(40, hi - lo);
      for (i = 0; i < d.length; i += 4) { g = Math.max(0, Math.min(255, ((d[i] - lo) * 255 / span) | 0)); d[i] = d[i + 1] = d[i + 2] = g; }
      x.putImageData(img, 0, 0);
      var blob = await new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.6); });
      if (blob && blob.size < file.size) return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    } catch (e) { /* use the original */ }
    return file;
  }

  // Reads the text that is already inside a PDF, line by line in reading order, in the browser, so only the text
  // (about 10 KB) is uploaded instead of the whole PDF (up to 5 MB). The reader library (about 1.8 MB) is fetched only now.
  // Returns { flow, rows } (two readings of the same page, see layout.js). Rejects with { code: 'pages' | 'scan' | 'read' }.
  var pdfLib = null;
  async function pdfText(file, maxPages) {
    if (!pdfLib) {
      pdfLib = import('./vendor/pdf.min.mjs').then(function (m) { m.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', document.baseURI).href; return m; });
    }
    var pdfjs;
    try { pdfjs = await pdfLib; } catch (e) { pdfLib = null; throw { code: 'read' }; }
    var doc;
    try { doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, verbosity: 0 }).promise; } catch (e) { throw { code: 'read' }; }
    try {
      if (doc.numPages > maxPages) throw { code: 'pages', pages: doc.numPages };
      var flow = [], rows = [];
      for (var n = 1; n <= doc.numPages; n++) {
        var pg = root.SMLayout.pdfPage((await (await doc.getPage(n)).getTextContent()).items);
        var mark = doc.numPages > 1 ? '--- page ' + n + ' of ' + doc.numPages + ' ---\n' : '';
        flow.push(mark + pg.flow); rows.push(mark + pg.rows);
      }
      var text = flow.join('\n\n');
      if ((text.match(/[\p{L}\p{N}]/gu) || []).length < 20) throw { code: 'scan' };
      if ((text.match(/[\uE000-\uF8FF\uFFFD]/g) || []).length > 8 && (text.match(/[\uE000-\uF8FF\uFFFD]/g) || []).length / text.length > 0.08) throw { code: 'scan' };
      return { flow: text, rows: rows.join('\n\n') };
    } finally { doc.destroy(); }
  }

  // Full-screen preview of one of the chosen files, with next / previous when there are several.
  // items: [{ name, kind, url }]; each item's url is the ORIGINAL file, so the owner sees what they chose.
  function preview(items, start) {
    var i = start, el = document.createElement('div');
    el.className = 'pv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    function draw() {
      var it = items[i];
      el.innerHTML = '<div class="pv-top"><span class="pv-name">' + esc(it.name) + '</span><span class="pv-count">' + (items.length > 1 ? (i + 1) + ' / ' + items.length : '') + '</span><button type="button" class="pv-x" aria-label="Close">' + root.SMIcons.svg('x', 22) + '</button></div>' +
        '<div class="pv-body">' + (it.kind === 'pdf'
          ? '<iframe src="' + it.url + '" title="' + esc(it.name) + '"></iframe><a class="btn small" target="_blank" rel="noopener" href="' + it.url + '">' + 'Open PDF' + root.SMIcons.svg('external', 18) + '</a>'
          : '<img src="' + it.url + '" alt="' + esc(it.name) + '">') + '</div>' +
        (items.length > 1 ? '<button type="button" class="pv-nav prev" aria-label="Previous">' + root.SMIcons.svg('back', 22) + '</button><button type="button" class="pv-nav next" aria-label="Next">' + root.SMIcons.svg('back', 22) + '</button>' : '');
      el.querySelector('.pv-x').onclick = close;
      var p = el.querySelector('.prev'), n = el.querySelector('.next');
      if (p) p.onclick = function () { i = (i + items.length - 1) % items.length; draw(); };
      if (n) n.onclick = function () { i = (i + 1) % items.length; draw(); };
    }
    function close() { document.removeEventListener('keydown', key); el.remove(); }
    function key(e) { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight' && items.length > 1) { i = (i + 1) % items.length; draw(); } else if (e.key === 'ArrowLeft' && items.length > 1) { i = (i + items.length - 1) % items.length; draw(); } }
    document.addEventListener('keydown', key);
    var sx = 0;
    el.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', function (e) { var dx = e.changedTouches[0].clientX - sx; if (items.length > 1 && Math.abs(dx) > 70) { i = (i + (dx < 0 ? 1 : items.length - 1)) % items.length; draw(); } }, { passive: true });
    document.body.appendChild(el); draw();
    return close;
  }
  root.SMFiles = { kind: kind, size: size, compress: compress, pdfText: pdfText, preview: preview };
})(window);
