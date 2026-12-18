'use strict';
// The editor's autosave: waits a moment after the last change, never runs two saves at once, saves again if something changed
// while saving, and can be asked to finish everything ("flush") before leaving. It does not know what a menu is: the editor
// tells it how to send and when there is something worth sending.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SMSaver = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // options: send() -> Promise, canSave() -> bool, onState(state, error), delay (ms, default 700)
  function create(o) {
    var timer = 0;
    var saving = null;
    var dirty = false;
    var failed = false;
    var holdUntil = 0; // while set, saving waits (used while a removal can still be undone)
    var state = function (s, e) { if (o.onState) o.onState(s, e); };

    async function run() {
      while (dirty && !failed) {
        if (!o.canSave()) { state('incomplete'); break; }
        dirty = false;
        try { await o.send(); } catch (e) { dirty = true; failed = true; state('error', e); }
      }
      if (!failed && !(dirty && !o.canSave())) state('saved');
    }
    function save() {
      clearTimeout(timer);
      if (saving) return saving;
      var p = run().then(clear, clear);
      function clear() { if (saving === p) saving = null; }
      saving = p; // set before any callback can run, so it can never be left behind
      return p;
    }
    // Something changed: save after a short pause (or `delay` ms).
    function changed(delay) {
      dirty = true;
      failed = false;
      clearTimeout(timer);
      if (!o.canSave()) { state('incomplete'); return; }
      state('saving');
      timer = setTimeout(save, Math.max(delay || o.delay || 700, holdUntil - Date.now()));
    }
    // Resolves when everything so far is saved; throws if it could not be.
    async function flush() {
      clearTimeout(timer);
      holdUntil = 0;
      await save();
      if (failed) throw new Error('not saved');
    }
    function retry() { failed = false; changed(50); }
    function hold(ms) { holdUntil = Date.now() + ms; }
    function release() { holdUntil = 0; }
    return { changed: changed, flush: flush, retry: retry, hold: hold, release: release, isDirty: function () { return dirty; }, isBusy: function () { return dirty || !!saving; }, hasFailed: function () { return failed; } };
  }
  return { create: create };
});
