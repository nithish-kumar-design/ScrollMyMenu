'use strict';
// The full-page menu editor: categories, and under each category its items (photo, name, price, short description).
// Everything is saved automatically a moment after typing, nothing is lost by leaving, and removals can be undone.
// The page that opens it (app.js) gives it: show(html), api(path, opts), thumb(item, categoryName), esc(text), toast(text, opts), store, onClose(store).
(function (root) {
  var Icons = root.SMIcons;
  var icon = function (n, s) { return Icons.svg(n, s); };

  function open(ctx) {
    var esc = ctx.esc;
    var seq = 0;
    var uid = function () { return 'k' + (++seq); };
    var newItemId = function () { return 'n' + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x'); };
    var $ = function (sel, el) { return (el || root.document.getElementById('app')).querySelector(sel); };

    var model = {
      name: ctx.store.name,
      cats: ctx.store.categories.map(function (c) {
        return { key: uid(), name: c.name, open: true, items: c.items.map(function (i) { return { key: uid(), id: i.id, title: i.title, price: i.price || '', subtext: i.subtext || '', image: i.image || '', busy: false }; }) };
      })
    };
    var latest = null; // the store as the server last saved it
    var picTarget = null;

    // ---- saving ----------------------------------------------------------------------------------
    function validItems() { return model.cats.reduce(function (n, c) { return n + c.items.filter(function (i) { return i.title.trim(); }).length; }, 0); }
    function payload() {
      var body = { categories: model.cats.map(function (c) { return { name: c.name, items: c.items.map(function (i) { return { id: i.id, title: i.title, price: i.price, subtext: i.subtext }; }) }; }) };
      if (model.name.trim()) body.name = model.name;
      return body;
    }
    function status(state, error) {
      var el = $('#edstatus');
      if (!el) return;
      el.dataset.state = state;
      el.disabled = state !== 'error';
      var label = { saved: 'Saved', saving: 'Saving…', error: 'Not saved. Tap to retry', incomplete: 'Add an item to save' }[state];
      if (state === 'error' && error && error.status === 401) label = 'Please log in again';
      el.innerHTML = (state === 'saved' ? icon('check', 16) : state === 'saving' ? '<i class="ed-dot"></i>' : '') + '<span>' + esc(label) + '</span>';
    }
    var saver = root.SMSaver.create({
      canSave: function () { return validItems() > 0; },
      onState: status,
      send: async function () {
        var r = await ctx.api('/api/store/' + ctx.store.id + '/menu', { method: 'PUT', body: payload() });
        latest = r.store;
      }
    });
    var changed = saver.changed, flush = saver.flush;
    function warn(e) { if (saver.isBusy()) { e.preventDefault(); e.returnValue = ''; } }
    root.addEventListener('beforeunload', warn);

    // ---- pieces of the page ------------------------------------------------------------------------
    function hintFor(it) {
      if (it.title.length > 34) return 'Long names are cut after 2 lines.';
      if (it.subtext.length > 70) return 'Long descriptions are cut after 2 lines.';
      return '';
    }
    function itemHtml(c, it) {
      var src = it.image ? ctx.thumb(it, c.name) : '';
      return '<div class="ed-item" data-i="' + it.key + '" data-c="' + c.key + '">' +
        '<div class="ed-photo">' +
          '<button type="button" class="ed-pic' + (src ? ' has' : '') + '" data-act="pic" aria-label="' + (src ? 'Change' : 'Add') + ' photo">' + (src ? '<img src="' + esc(src) + '" alt="">' : icon('camera', 22) + '<span>Photo</span>') + '</button>' +
          (src && !it.busy ? '<button type="button" class="ed-picx" data-act="picDel" aria-label="Remove photo">' + icon('x', 14) + '</button>' : '') +
          (it.busy ? '<span class="ed-spin" role="status" aria-label="Uploading"></span>' : '') +
        '</div>' +
        '<div class="ed-fields">' +
          '<input class="input sm" data-f="title" value="' + esc(it.title) + '" placeholder="Item name" maxlength="80" enterkeyhint="next" autocomplete="off" aria-label="Item name">' +
          '<input class="input sm" data-f="price" value="' + esc(it.price) + '" placeholder="Price, e.g. ₹250 or From $9" maxlength="40" enterkeyhint="next" autocomplete="off" aria-label="Price">' +
        '</div>' +
        '<input class="input sm ed-sub" data-f="subtext" value="' + esc(it.subtext) + '" placeholder="Short description (optional)" maxlength="140" enterkeyhint="done" autocomplete="off" aria-label="Description">' +
        '<div class="ed-tools"><span class="ed-hint" data-hint>' + esc(hintFor(it)) + '</span>' +
          '<button type="button" class="ico sm" data-act="itUp" aria-label="Move item up">' + icon('up', 16) + '</button>' +
          '<button type="button" class="ico sm" data-act="itDown" aria-label="Move item down">' + icon('down', 16) + '</button>' +
          '<button type="button" class="ico sm" data-act="itMove" aria-label="Move to another category" title="Move to another category">' + icon('move', 16) + '</button>' +
          '<button type="button" class="ico sm danger" data-act="itDel" aria-label="Remove item">' + icon('trash', 16) + '</button>' +
        '</div>' +
      '</div>';
    }
    function dupName(c) { var n = c.name.trim().toLowerCase(); return !!n && model.cats.some(function (o) { return o !== c && o.name.trim().toLowerCase() === n; }); }
    function catHtml(c) {
      var n = c.items.length;
      return '<section class="ed-cat" id="cat-' + c.key + '" data-c="' + c.key + '">' +
        '<div class="ed-cat-head">' +
          '<button type="button" class="ico" data-act="toggle" aria-expanded="' + c.open + '" aria-label="' + (c.open ? 'Collapse' : 'Expand') + ' category">' + icon(c.open ? 'up' : 'down', 20) + '</button>' +
          '<input class="input ed-catname" data-f="catName" value="' + esc(c.name) + '" placeholder="Category name, e.g. Starters" maxlength="30" enterkeyhint="next" autocomplete="off" aria-label="Category name">' +
        '</div>' +
        '<div class="ed-cat-sub"><span class="ed-count">' + n + (n === 1 ? ' item' : ' items') + '</span><span class="ed-hint" data-dup>' + (dupName(c) ? 'Another category has this name, so a number will be added.' : '') + '</span>' +
          '<button type="button" class="ico sm" data-act="catUp" aria-label="Move category up">' + icon('up', 16) + '</button>' +
          '<button type="button" class="ico sm" data-act="catDown" aria-label="Move category down">' + icon('down', 16) + '</button>' +
          '<button type="button" class="ico sm danger" data-act="catDel" aria-label="Remove category">' + icon('trash', 16) + '</button>' +
        '</div>' +
        (c.open ? '<div class="ed-items">' + c.items.map(function (it) { return itemHtml(c, it); }).join('') +
          '<button type="button" class="ed-add" data-act="addItem">' + 'Add item ' + icon('plus', 18) + '</button></div>' : '') +
      '</section>';
    }
    function chipsHtml() {
      if (model.cats.length < 2) return '';
      return '<nav class="ed-chips" aria-label="Jump to a category">' + model.cats.map(function (c) { return '<button type="button" class="ed-chip" data-act="jump" data-c="' + c.key + '">' + esc(c.name.trim() || 'Untitled') + '</button>'; }).join('') + '</nav>';
    }
    function bodyHtml() {
      if (!model.cats.length) return '<div class="ed-empty"><strong>Your menu is empty</strong><span>Add a category, like Starters or Haircuts, then add its items.</span></div>';
      return model.cats.map(catHtml).join('');
    }
    function renderCats(keepFocus) {
      var y = root.scrollY;
      // ---- "please check": lines of the owner's menu we could not place, and items we are not sure about -------
    var review = JSON.parse(JSON.stringify(ctx.store.review || { missed: [], doubtful: [], notes: [] }));
    review.missed = review.missed || []; review.doubtful = review.doubtful || []; review.notes = review.notes || [];
    function reviewCount() { return review.missed.length + review.doubtful.length + (review.notes.length ? 1 : 0); }
    function reviewHtml() {
      if (!reviewCount()) return '';
      var h = '<section class="ed-card ed-review"><div class="ed-rv-h">' + icon('eye', 20) + '<strong>Please check these</strong></div>' +
        '<p class="small" style="margin:4px 0 10px">We read your menu but were not sure about the lines below. Nothing was thrown away.</p>';
      review.notes.forEach(function (n) { h += '<p class="ed-rv-note">' + esc(n) + '</p>'; });
      if (review.notes.length) h += '<button type="button" class="ed-rv-btn" data-act="rvNotes">Got it</button>';
      if (review.missed.length) {
        h += '<div class="ed-rv-t">From your menu, not placed yet</div>';
        review.missed.forEach(function (l, i) { h += '<div class="ed-rv-row"><span>' + esc(l) + '</span><span class="ed-rv-b"><button type="button" class="ed-rv-btn pri" data-act="rvAdd" data-n="' + i + '">Add</button><button type="button" class="ed-rv-btn" data-act="rvSkip" data-n="' + i + '">Skip</button></span></div>'; });
        h += '<label class="small ed-rv-to">Add to <select id="rvcat">' + model.cats.map(function (c) { return '<option value="' + c.key + '">' + esc(c.name || 'New category') + '</option>'; }).join('') + '</select></label>';
      }
      if (review.doubtful.length) {
        h += '<div class="ed-rv-t">Items to double check</div>';
        review.doubtful.forEach(function (d, i) { h += '<div class="ed-rv-row"><span><b>' + esc(d.title) + '</b><br><small>' + esc(d.reason) + '</small></span><span class="ed-rv-b"><button type="button" class="ed-rv-btn" data-act="rvOk" data-n="' + i + '">Looks OK</button></span></div>'; });
      }
      return h + '</section>';
    }
    function renderReview() { var el = $('#edreview'); if (el) el.innerHTML = reviewHtml(); }
    function saveReview() {
      ctx.api('/api/store/' + ctx.store.id + '/review', { method: 'PUT', body: { missed: review.missed, doubtful: review.doubtful.map(function (d) { return d.title; }), notes: review.notes.length > 0 } })
        .then(function (r) { ctx.store.review = r.store.review; if (latest) latest.review = r.store.review; })
        .catch(function () { /* the list is only a helper: it stays on the server until saved */ });
    }
    // "Paneer Tikka | 220" or "Veg Roll Rs 180/-" -> { title, price }
    function parseLine(line) {
      var m = /^(.*?)[\s|.:\-–]*((?:[₹$€£]|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?\s*(?:\/-)?)\s*$/i.exec(line.replace(/\s*\|\s*/g, ' '));
      return m && m[1].trim() ? { title: m[1].trim(), price: m[2].trim() } : { title: line.replace(/\s*\|\s*/g, ' ').trim(), price: '' };
    }
    renderReview();
    $('#edchips').innerHTML = chipsHtml();
      $('#edcats').innerHTML = bodyHtml();
      root.scrollTo(0, y);
      if (keepFocus) { var f = $(keepFocus); if (f) f.focus({ preventScroll: true }); }
    }
    function findCat(key) { return model.cats.filter(function (c) { return c.key === key; })[0]; }
    function findItem(c, key) { return c.items.filter(function (i) { return i.key === key; })[0]; }
    function swap(list, i, j) { if (j < 0 || j >= list.length) return false; var t = list[i]; list[i] = list[j]; list[j] = t; return true; }
    function snapshot() { return JSON.stringify(model.cats.map(function (c) { return { key: c.key, name: c.name, open: c.open, items: c.items.map(function (i) { return { key: i.key, id: i.id, title: i.title, price: i.price, subtext: i.subtext, image: i.image, busy: false }; }) }; })); }
    function removedWithUndo(snap, text) {
      saver.hold(5200); // wait out the undo time before saving, so a restored picture is never lost
      changed();
      ctx.toast(text, { action: 'Undo', ms: 5000, fn: function () { saver.release(); model.cats = JSON.parse(snap); renderCats(); changed(); } });
    }

    // ---- actions -------------------------------------------------------------------------------------
    var actions = {
      rvNotes: function () { review.notes = []; renderReview(); saveReview(); },
      rvSkip: function (c, it, b) { review.missed.splice(+b.dataset.n, 1); renderReview(); saveReview(); },
      rvOk: function (c, it, b) { review.doubtful.splice(+b.dataset.n, 1); renderReview(); saveReview(); },
      rvAdd: function (c, it, b) {
        var line = review.missed[+b.dataset.n], p = parseLine(line), sel = $('#rvcat'), cat = (sel && findCat(sel.value)) || model.cats[model.cats.length - 1];
        if (!cat) { cat = { key: uid(), name: 'Menu', open: true, items: [] }; model.cats.push(cat); }
        cat.items.push({ key: uid(), id: newItemId(), title: p.title.slice(0, 80), price: p.price.slice(0, 40), subtext: '', image: '', busy: false });
        review.missed.splice(+b.dataset.n, 1);
        renderCats(); renderReview(); saveReview(); changed();
        ctx.toast('Added to ' + (cat.name || 'your menu') + '. You can edit it below.');
      },
      back: function () { close(); },
      done: function () { close(); },
      retry: function () { saver.retry(); },
      toggle: function (c) { c.open = !c.open; replaceCat(c); },
      addCat: function () {
        var c = { key: uid(), name: '', open: true, items: [{ key: uid(), id: newItemId(), title: '', price: '', subtext: '', image: '', busy: false }] };
        model.cats.push(c);
        renderCats();
        var el = $('#cat-' + c.key + ' [data-f=catName]');
        if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true }); }
        changed();
      },
      addItem: function (c) {
        var it = { key: uid(), id: newItemId(), title: '', price: '', subtext: '', image: '', busy: false };
        c.items.push(it);
        replaceCat(c);
        var el = $('[data-i="' + it.key + '"] [data-f=title]');
        if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus({ preventScroll: true }); }
        changed();
      },
      catUp: function (c) { if (swap(model.cats, model.cats.indexOf(c), model.cats.indexOf(c) - 1)) { renderCats('#cat-' + c.key + ' [data-act=catUp]'); flash('#cat-' + c.key); changed(); } },
      catDown: function (c) { if (swap(model.cats, model.cats.indexOf(c), model.cats.indexOf(c) + 1)) { renderCats('#cat-' + c.key + ' [data-act=catDown]'); flash('#cat-' + c.key); changed(); } },
      catDel: function (c) { var snap = snapshot(); model.cats.splice(model.cats.indexOf(c), 1); renderCats(); removedWithUndo(snap, 'Category removed'); },
      itUp: function (c, it) { if (swap(c.items, c.items.indexOf(it), c.items.indexOf(it) - 1)) { replaceCat(c); focusItem(it, 'itUp'); changed(); } },
      itDown: function (c, it) { if (swap(c.items, c.items.indexOf(it), c.items.indexOf(it) + 1)) { replaceCat(c); focusItem(it, 'itDown'); changed(); } },
      // Move an item to another category (or a new one). Its photo and details go with it.
      itMove: function (c, it) {
        var others = model.cats.filter(function (o) { return o !== c; });
        var sheet = root.document.createElement('div');
        sheet.className = 'shs'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Move to another category');
        sheet.innerHTML = '<div class="shs-bg" data-close></div><div class="shs-card"><div class="shs-top"><strong>Move &ldquo;' + esc((it.title || 'this item').slice(0, 40)) + '&rdquo; to</strong><button type="button" class="shs-x" data-close aria-label="Close">' + icon('x', 20) + '</button></div>' +
          '<div class="mv-list">' + others.map(function (o) { return '<button type="button" class="mv-row" data-to="' + o.key + '"><span>' + esc(o.name || 'New category') + '</span><small>' + o.items.length + (o.items.length === 1 ? ' item' : ' items') + '</small></button>'; }).join('') +
          '<button type="button" class="mv-row new" data-to="new"><span>' + icon('plus', 18) + ' New category</span></button></div></div>';
        root.document.body.appendChild(sheet);
        function close() { sheet.remove(); }
        sheet.addEventListener('click', function (e) {
          if (e.target.closest('[data-close]')) return close();
          var b = e.target.closest('[data-to]');
          if (!b) return;
          close();
          var snap = snapshot(), target;
          if (b.dataset.to === 'new') { target = { key: uid(), name: '', open: true, items: [] }; model.cats.push(target); } else target = findCat(b.dataset.to);
          c.items.splice(c.items.indexOf(it), 1);
          target.items.push(it);
          target.open = true;
          renderCats();
          var el = $('[data-i="' + it.key + '"]');
          if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); flash('[data-i="' + it.key + '"]'); }
          if (b.dataset.to === 'new') { var nm = $('#cat-' + target.key + ' [data-f=catName]'); if (nm) nm.focus({ preventScroll: true }); }
          removedWithUndo(snap, 'Moved to ' + (target.name || 'a new category'));
        });
      },
      itDel: function (c, it) { var snap = snapshot(); c.items.splice(c.items.indexOf(it), 1); replaceCat(c); removedWithUndo(snap, 'Item removed'); },
      jump: function (c) { var el = $('#cat-' + c.key); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      pic: function (c, it) {
        if (!it.title.trim()) { ctx.toast('Add the item name first, then its photo.'); var t = $('[data-i="' + it.key + '"] [data-f=title]'); if (t) t.focus(); return; }
        picTarget = { c: c, it: it };
        var f = $('#edfile'); f.value = ''; f.click();
      },
      picDel: async function (c, it) {
        it.busy = true; replaceItem(c, it);
        try { await flush(); await ctx.api('/api/store/' + ctx.store.id + '/items/' + it.id + '/image', { method: 'DELETE' }); it.image = ''; } catch (e) { ctx.toast(e.message || 'Could not remove the photo.'); }
        it.busy = false; replaceItem(c, it);
      }
    };
    function flash(sel) { var el = $(sel); if (el) { el.classList.add('moved'); setTimeout(function () { el.classList.remove('moved'); }, 900); } }
    function focusItem(it, act) { var b = $('[data-i="' + it.key + '"] [data-act=' + act + ']'); if (b) { b.focus({ preventScroll: true }); flash('[data-i="' + it.key + '"]'); } }
    function replaceCat(c) { var el = $('#cat-' + c.key); if (!el) return renderCats(); var y = root.scrollY; el.outerHTML = catHtml(c); root.scrollTo(0, y); refreshChips(); }
    function replaceItem(c, it) { var el = $('[data-i="' + it.key + '"]'); if (el) el.outerHTML = itemHtml(c, it); }
    function refreshChips() { var el = $('#edchips'); if (el) el.innerHTML = chipsHtml(); }

    // A picture: made square and light (480 px) on the phone first, so it uploads fast on a weak connection.
    async function squareJpeg(file) {
      var bmp;
      try { bmp = await root.createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { bmp = await root.createImageBitmap(file); }
      var s = Math.min(bmp.width, bmp.height);
      var canvas = root.document.createElement('canvas');
      canvas.width = canvas.height = 480;
      canvas.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 480, 480);
      return new Promise(function (res, rej) { canvas.toBlob(function (b) { if (b) res(b); else rej(new Error('picture')); }, 'image/jpeg', 0.8); });
    }
    async function setPhoto(c, it, file) {
      it.busy = true; replaceItem(c, it);
      try {
        var blob;
        try { blob = await squareJpeg(file); } catch (e) { throw new Error('We could not read that picture. Please try a JPG or PNG.'); }
        await flush(); // the item must be saved before it can have a picture
        var r = await ctx.api('/api/store/' + ctx.store.id + '/items/' + it.id + '/image', { method: 'POST', raw: blob });
        it.image = r.image;
      } catch (e) { ctx.toast(e.message || 'Could not add the picture.'); }
      it.busy = false; replaceItem(c, it);
    }

    async function close() {
      var btns = root.document.querySelectorAll('[data-act=back],[data-act=done]');
      btns.forEach(function (b) { b.disabled = true; });
      if (saver.isDirty() && !validItems()) { ctx.toast('Your menu needs at least one item with a name.'); btns.forEach(function (b) { b.disabled = false; }); return; }
      try { await flush(); } catch (e) { ctx.toast('We could not save your changes. Please check your internet and try again.'); btns.forEach(function (b) { b.disabled = false; }); return; }
      root.removeEventListener('beforeunload', warn);
      ctx.onClose(latest || ctx.store);
    }

    // ---- the page ------------------------------------------------------------------------------------
    ctx.show(
      '<div class="ed">' +
        '<header class="ed-top">' +
          '<button type="button" class="ed-back" data-act="back">' + icon('back', 20) + '<span>Back</span></button>' +
          '<div class="ed-title">Edit menu</div>' +
          '<button type="button" class="ed-status" id="edstatus" data-act="retry" data-state="saved" disabled>' + icon('check', 16) + '<span>Saved</span></button>' +
        '</header>' +
        '<section class="ed-card">' +
          '<label class="field" for="edname">Store name</label>' +
          '<input class="input" id="edname" data-f="storeName" value="' + esc(model.name) + '" maxlength="60" enterkeyhint="done" autocomplete="off">' +
          '<p class="ed-hint" id="ednamehint"></p>' +
        '</section>' +
        '<div id="edreview"></div>' +
        '<div id="edchips"></div>' +
        '<div id="edcats"></div>' +
        '<button type="button" class="ed-add big" data-act="addCat">' + 'Add category ' + icon('plus', 20) + '</button>' +
        '<input type="file" id="edfile" accept="image/jpeg,image/png,image/webp,image/*" hidden>' +
        '<div class="actionbar editbar"><button type="button" class="btn primary" data-act="done">Done</button></div>' +
      '</div>', 'ed-screen');
    // ---- "please check": lines of the owner's menu we could not place, and items we are not sure about -------
    var review = JSON.parse(JSON.stringify(ctx.store.review || { missed: [], doubtful: [], notes: [] }));
    review.missed = review.missed || []; review.doubtful = review.doubtful || []; review.notes = review.notes || [];
    function reviewCount() { return review.missed.length + review.doubtful.length + (review.notes.length ? 1 : 0); }
    function reviewHtml() {
      if (!reviewCount()) return '';
      var h = '<section class="ed-card ed-review"><div class="ed-rv-h">' + icon('eye', 20) + '<strong>Please check these</strong></div>' +
        '<p class="small" style="margin:4px 0 10px">We read your menu but were not sure about the lines below. Nothing was thrown away.</p>';
      review.notes.forEach(function (n) { h += '<p class="ed-rv-note">' + esc(n) + '</p>'; });
      if (review.notes.length) h += '<button type="button" class="ed-rv-btn" data-act="rvNotes">Got it</button>';
      if (review.missed.length) {
        h += '<div class="ed-rv-t">From your menu, not placed yet</div>';
        review.missed.forEach(function (l, i) { h += '<div class="ed-rv-row"><span>' + esc(l) + '</span><span class="ed-rv-b"><button type="button" class="ed-rv-btn pri" data-act="rvAdd" data-n="' + i + '">Add</button><button type="button" class="ed-rv-btn" data-act="rvSkip" data-n="' + i + '">Skip</button></span></div>'; });
        h += '<label class="small ed-rv-to">Add to <select id="rvcat">' + model.cats.map(function (c) { return '<option value="' + c.key + '">' + esc(c.name || 'New category') + '</option>'; }).join('') + '</select></label>';
      }
      if (review.doubtful.length) {
        h += '<div class="ed-rv-t">Items to double check</div>';
        review.doubtful.forEach(function (d, i) { h += '<div class="ed-rv-row"><span><b>' + esc(d.title) + '</b><br><small>' + esc(d.reason) + '</small></span><span class="ed-rv-b"><button type="button" class="ed-rv-btn" data-act="rvOk" data-n="' + i + '">Looks OK</button></span></div>'; });
      }
      return h + '</section>';
    }
    function renderReview() { var el = $('#edreview'); if (el) el.innerHTML = reviewHtml(); }
    function saveReview() {
      ctx.api('/api/store/' + ctx.store.id + '/review', { method: 'PUT', body: { missed: review.missed, doubtful: review.doubtful.map(function (d) { return d.title; }), notes: review.notes.length > 0 } })
        .then(function (r) { ctx.store.review = r.store.review; if (latest) latest.review = r.store.review; })
        .catch(function () { /* the list is only a helper: it stays on the server until saved */ });
    }
    // "Paneer Tikka | 220" or "Veg Roll Rs 180/-" -> { title, price }
    function parseLine(line) {
      var m = /^(.*?)[\s|.:\-–]*((?:[₹$€£]|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?\s*(?:\/-)?)\s*$/i.exec(line.replace(/\s*\|\s*/g, ' '));
      return m && m[1].trim() ? { title: m[1].trim(), price: m[2].trim() } : { title: line.replace(/\s*\|\s*/g, ' ').trim(), price: '' };
    }
    renderReview();
    $('#edchips').innerHTML = chipsHtml();
    $('#edcats').innerHTML = bodyHtml();
    nameHint();

    function nameHint() {
      var h = $('#ednamehint'); if (!h) return;
      h.textContent = !model.name.trim() ? 'Please enter your store name.' : (Array.from(model.name.trim()).length > 24 ? 'Only the first 24 characters show at the top of your menu.' : '');
    }

    var rootEl = $('.ed');
    rootEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b || b.disabled) return;
      var act = b.dataset.act, host = b.closest('[data-c]');
      var c = host ? findCat(host.dataset.c) : null;
      var itHost = b.closest('[data-i]');
      var it = c && itHost ? findItem(c, itHost.dataset.i) : null;
      if (b.dataset.c && !c) c = findCat(b.dataset.c);
      if (actions[act]) actions[act](c, it, b);
    });
    rootEl.addEventListener('input', function (ev) {
      var el = ev.target.closest('[data-f]');
      if (!el) return;
      var f = el.dataset.f;
      if (f === 'storeName') { model.name = el.value; nameHint(); changed(); return; }
      var host = el.closest('[data-c]'), c = host && findCat(host.dataset.c);
      if (!c) return;
      if (f === 'catName') {
        c.name = el.value;
        model.cats.forEach(function (o) { var h = $('#cat-' + o.key + ' [data-dup]'); if (h) h.textContent = dupName(o) ? 'Another category has this name, so a number will be added.' : ''; });
        refreshChips();
      } else {
        var it = findItem(c, el.closest('[data-i]').dataset.i);
        it[f] = el.value;
        var hint = el.closest('.ed-item').querySelector('[data-hint]');
        if (hint) hint.textContent = hintFor(it);
      }
      changed();
    });
    rootEl.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' || ev.shiftKey) return;
      var el = ev.target.closest('[data-f]');
      if (!el) return;
      ev.preventDefault();
      var f = el.dataset.f, card = el.closest('.ed-item');
      if (f === 'title') card.querySelector('[data-f=price]').focus();
      else if (f === 'price') card.querySelector('[data-f=subtext]').focus();
      else if (f === 'catName') { var t = el.closest('.ed-cat').querySelector('[data-f=title]'); if (t) t.focus(); else el.blur(); } else el.blur();
    });
    $('#edfile').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (file && picTarget) setPhoto(picTarget.c, picTarget.it, file);
      picTarget = null;
    });
    root.scrollTo(0, 0);
  }

  root.SMEditor = { open: open };
})(typeof self !== 'undefined' ? self : this);
