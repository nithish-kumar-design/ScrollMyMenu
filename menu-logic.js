'use strict';
// Checks and tidies a menu sent by the editor, so only clean data is ever stored.
// The editor sends the whole menu each time it saves: { name, categories: [ { name, items: [ { id, title, price, subtext } ] } ] }.
// Pictures are never taken from the editor: they are kept by item id from what is already stored.
// Used by the server, and by the browser-only demo (as window.SMMenu), so both behave the same.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('crypto').randomBytes(5).toString('hex'));
  else root.SMMenu = factory(() => { const a = new Uint8Array(5); root.crypto.getRandomValues(a); return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); });
})(typeof self !== 'undefined' ? self : this, function (randomHex) {
const LIMITS = { name: 60, category: 30, title: 80, price: 40, subtext: 140, categories: 40 };
const ID_RE = /^[a-z0-9]{1,14}$/;
const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
const newItemId = () => 'i' + randomHex();

function bad(error, message) { return { error: { error, message } }; }

// current: the stored store (to keep pictures). maxItems: the most items one menu may hold.
function cleanMenu(body, current, maxItems) {
  if (!body || !Array.isArray(body.categories)) return bad('bad_menu', 'The menu could not be read.');
  let name = current.name;
  if (body.name !== undefined) {
    name = clip(body.name, LIMITS.name);
    if (!name) return bad('name', 'Please enter a store name.');
  }
  const kept = new Map(); // item id -> its picture, if it has one
  current.categories.forEach((c) => c.items.forEach((it) => kept.set(it.id, { image: it.image || '', color: it.color || '', userImage: !!it.userImage })));

  const usedIds = new Set();
  const usedNames = new Set();
  const categories = [];
  let total = 0;
  for (const c of body.categories.slice(0, LIMITS.categories)) {
    if (!c || !Array.isArray(c.items)) continue;
    const items = [];
    for (const raw of c.items) {
      const title = clip(raw && raw.title, LIMITS.title);
      if (!title) continue; // an item needs a name
      total += 1;
      if (total > maxItems) return bad('too_many', `A menu can have up to ${maxItems} items.`);
      let id = raw && typeof raw.id === 'string' && ID_RE.test(raw.id) && !usedIds.has(raw.id) ? raw.id : newItemId();
      usedIds.add(id);
      const pic = kept.get(id) || { image: '', color: '', userImage: false };
      const it = { id, title, price: clip(raw.price, LIMITS.price), subtext: clip(raw.subtext, LIMITS.subtext), image: pic.image, color: pic.color };
      if (pic.userImage) it.userImage = true;
      items.push(it);
    }
    if (!items.length) continue; // a category with no items is dropped
    // The menu page tells categories apart by name, so two with the same name get a number.
    let cname = clip(c.name, LIMITS.category) || 'Menu';
    let n = 2;
    while (usedNames.has(cname.toLowerCase())) { const suffix = ' ' + n++; cname = clip(c.name, LIMITS.category - suffix.length) + suffix; if (!clip(c.name, 1)) cname = 'Menu' + suffix; }
    usedNames.add(cname.toLowerCase());
    categories.push({ name: cname, items });
  }
  if (!categories.length) return bad('empty', 'A menu needs at least one item.');
  return { name, categories, removedIds: [...kept.keys()].filter((id) => !usedIds.has(id)) };
}

return { cleanMenu, LIMITS, ID_RE, clip };
});
