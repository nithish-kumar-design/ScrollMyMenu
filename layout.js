'use strict';
// Turns the pieces of text found on a page (each with its position) into lines of text. Used for PDFs (in the browser and on
// the server) and for photos (the words the text reader found). Two views of the same page are made, because menus are laid out
// in many ways and no single reading order is right for all of them:
//   flow: the order the page's own text comes in (it follows columns and sections, usually the logical order)
//   rows: strictly left to right, row by row, with " | " wherever there is a wide gap (shows name ... price pairs and columns)
// The organiser reads "flow" first and "rows" only if a check shows something was missed.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SMLayout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var median = function (a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[Math.floor(s.length / 2)] : 0; };

  // words: [{ x0, x1, y0, y1, t }] with y growing downwards.
  function rowsText(words) {
    var ws = words.filter(function (w) { return w.t && String(w.t).trim(); }).map(function (w) { return { x0: w.x0, x1: w.x1, yc: (w.y0 + w.y1) / 2, h: Math.max(1, w.y1 - w.y0), t: String(w.t).trim() }; });
    ws.sort(function (a, b) { return a.yc - b.yc; });
    var rows = [];
    ws.forEach(function (w) {
      var r = rows[rows.length - 1];
      if (r && Math.abs(w.yc - r.yc) <= 0.55 * Math.min(w.h, r.h)) { r.words.push(w); r.yc = (r.yc * (r.words.length - 1) + w.yc) / r.words.length; r.h = Math.min(r.h, w.h); }
      else rows.push({ yc: w.yc, h: w.h, words: [w] });
    });
    return rows.map(function (r) {
      r.words.sort(function (a, b) { return a.x0 - b.x0; });
      var cw = median(r.words.map(function (w) { return (w.x1 - w.x0) / Math.max(1, w.t.length); })) || 5;
      var out = r.words[0].t;
      for (var i = 1; i < r.words.length; i++) out += (r.words[i].x0 - r.words[i - 1].x1 > 3 * cw ? ' | ' : ' ') + r.words[i].t;
      return out;
    }).join('\n');
  }

  // One PDF page from pdf.js text items ({ str, transform, width, height, hasEOL }) -> { flow, rows }
  function pdfPage(items) {
    var flow = '', lastY = null, words = [];
    items.forEach(function (t) {
      if (!t.str) return;
      var y = t.transform[5], x = t.transform[4], h = Math.abs(t.height) || 10;
      if (t.str.trim()) words.push({ x0: x, x1: x + (t.width || t.str.length * h * 0.5), y0: -y - h, y1: -y, t: t.str });
      if (lastY !== null && Math.abs(y - lastY) > h * 0.6 && flow && !/\n$/.test(flow)) flow += '\n';
      flow += t.str;
      if (t.hasEOL && !/\n$/.test(flow)) flow += '\n';
      lastY = y;
    });
    return { flow: flow.split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join('\n'), rows: rowsText(words) };
  }

  return { rowsText: rowsText, pdfPage: pdfPage };
});
