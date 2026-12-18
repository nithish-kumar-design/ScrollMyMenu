'use strict';
// Indian mobile numbers for the login screen: "+91" is fixed in front, the person types only the 10 digits.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SMPhone = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Whatever was typed, pasted or auto-filled -> at most 10 digits. A pasted "+91 98765 43210" (12 digits with the country
  // code) or "09876543210" (11 digits with a leading zero) loses the extra part. Typing never gets past 10 digits, so a number
  // that really starts with 91 is safe: it is only treated as having a country code when there are 12 or more digits.
  function digits(raw) {
    var d = String(raw == null ? '' : raw).replace(/\D/g, '');
    if (d.length >= 12 && d.slice(0, 2) === '91') d = d.slice(2);
    else if (d.length === 11 && d.charAt(0) === '0') d = d.slice(1);
    return d.slice(0, 10);
  }
  // 9876543210 -> "98765 43210"
  function format(d) { return d.length > 5 ? d.slice(0, 5) + ' ' + d.slice(5) : d; }
  // Mobile numbers in India start with 6, 7, 8 or 9.
  function valid(d) { return /^[6-9]\d{9}$/.test(d); }
  function e164(d) { return '+91' + d; }
  // After the box is reformatted, where the caret goes: just after the same number of digits as before.
  function caretAfter(formatted, digitsBefore) {
    if (digitsBefore <= 0) return 0;
    var seen = 0;
    for (var i = 0; i < formatted.length; i++) { if (/\d/.test(formatted.charAt(i))) seen++; if (seen === digitsBefore) return i + 1; }
    return formatted.length;
  }
  return { digits: digits, format: format, valid: valid, e164: e164, caretAfter: caretAfter };
});
