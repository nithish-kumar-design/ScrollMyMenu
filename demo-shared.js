'use strict';
// Shared by the demo portal and the demo menu page. The "backend" of the demo is only a link: the whole menu
// is packed (compressed) into the part of the address after "#", so nothing is stored on any server.
// Needs fflate.js loaded first.
(function () {
  var b64u = {
    enc: function (u8) {
      var s = '';
      for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    dec: function (str) {
      var b = str.replace(/-/g, '+').replace(/_/g, '/');
      var bin = atob(b + '==='.slice((b.length + 3) % 4));
      var u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return u;
    }
  };

  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    var k = function (n) { return (n + h / 30) % 12; };
    var a = s * Math.min(l, 1 - l);
    var f = function (n) { return Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))); };
    return '#' + [f(0), f(8), f(4)].map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
  }
  function demoColor(category) { return hslToHex(hash(category) % 360, 45, 30); }

  // A simple drawn plate, different for every item, standing in for the generated photo.
  function demoSvgUri(title, category) {
    var h = hash(category) % 360;
    var r = function (n, i) { return (hash(title + ':' + n + ':' + i) % 1000) / 1000; };
    var dots = '', count = 6 + (hash(title) % 5);
    for (var i = 0; i < count; i++) {
      var a = r('a', i) * Math.PI * 2, d = Math.sqrt(r('d', i)) * 150, size = 14 + r('s', i) * 34, hue = (h + 20 + r('h', i) * 70) % 360;
      dots += '<circle cx="' + (250 + Math.cos(a) * d).toFixed(1) + '" cy="' + (250 + Math.sin(a) * d).toFixed(1) + '" r="' + size.toFixed(1) + '" fill="hsl(' + hue.toFixed(0) + ',60%,' + (40 + r('l', i) * 25).toFixed(0) + '%)" opacity=".92"/>';
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500" viewBox="0 0 500 500"><defs><radialGradient id="g" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="hsl(' + h + ',42%,34%)"/><stop offset="1" stop-color="hsl(' + h + ',48%,12%)"/></radialGradient></defs><rect width="500" height="500" fill="url(#g)"/><circle cx="250" cy="262" r="205" fill="#000" opacity=".25"/><circle cx="250" cy="250" r="200" fill="#f4efe6"/><circle cx="250" cy="250" r="168" fill="#e6dfd1"/><circle cx="250" cy="250" r="160" fill="#f9f6ef"/>' + dots + '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  // store: { name, categories: [ { name, items: [ { title, price, subtext, image } ] } ] }  ->  short text for a link
  function packStore(store) {
    var arr = [store.name, store.categories.map(function (c) { return [c.name, c.items.map(function (i) { return [i.title, i.price || '', i.subtext || '', i.image ? 1 : 0]; })]; })];
    return b64u.enc(fflate.deflateSync(fflate.strToU8(JSON.stringify(arr)), { level: 9 }));
  }
  function unpackStore(text) {
    var arr = JSON.parse(fflate.strFromU8(fflate.inflateSync(b64u.dec(text))));
    return {
      name: String(arr[0] || ''),
      categories: arr[1].map(function (c) {
        return { name: String(c[0]), items: c[1].map(function (i) {
          var o = { title: String(i[0]) };
          if (i[1]) o.price = String(i[1]);
          if (i[2]) o.subtext = String(i[2]);
          if (i[3]) { o.image = demoSvgUri(String(i[0]), String(c[0])); o.color = demoColor(String(c[0])); }
          return o;
        }) };
      })
    };
  }

  window.SMDemo = { packStore: packStore, unpackStore: unpackStore, demoColor: demoColor, demoSvgUri: demoSvgUri };
})();
