'use strict';
// Keeps the main button visible above the phone's on-screen keyboard, so nobody has to tap Back to close the keyboard
// (which, in a browser, can leave the page). Sets --kb (the keyboard's height in px) and an "kb" class on <html> while it is open.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SMKeyboard = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  // Height of the part of the page the keyboard covers. vv is window.visualViewport.
  function offset(innerHeight, vv) {
    if (!vv) return 0;
    if (vv.scale && vv.scale > 1.01) return 0; // pinch-zoomed, not a keyboard
    return Math.max(0, Math.round(innerHeight - vv.height - (vv.offsetTop || 0)));
  }
  function watch() {
    var win = root, vv = win.visualViewport, el = win.document.documentElement;
    if (!vv) return;
    var update = function () {
      var kb = offset(win.innerHeight, vv);
      el.style.setProperty('--kb', kb + 'px');
      el.classList.toggle('kb', kb > 80);
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
  }
  return { offset: offset, watch: watch };
});
