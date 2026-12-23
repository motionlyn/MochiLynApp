/* MochiLyn App overlay (disuntik ke index.html oleh MainActivity, sebelum skrip situs). Tanpa token (di browser biasa) file ini tidak melakukan apa-apa. */
(function () {
  'use strict';
  var T = window.__MOCHI_TOKEN, B = window.MochiApp;
  if (!T || !B) return;
  document.documentElement.classList.add('mochi-app');
  // 1) Situs sudah ada di dalam APK: service worker / cache situs tidak dipakai
  try { delete Navigator.prototype.serviceWorker; } catch (e) { /* abaikan */ }
  try { if (navigator.serviceWorker) Object.defineProperty(navigator, 'serviceWorker', { get: function () { return undefined; } }); } catch (e) { /* abaikan */ }

  window.mochiCekUpdate = function () { B.checkUpdate(T); };

  // 2) Unduhan blob:/data: -> Download/MochiLynD (potongan base64 ke bridge)
  function baca(blob, awal, akhir) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result), i = s.indexOf(','); ok(i >= 0 ? s.slice(i + 1) : ''); };
      r.onerror = function () { no(r.error); };
      r.readAsDataURL(blob.slice(awal, akhir));
    });
  }
  window.__mochiBlob = async function (url, nama, mime) {
    var id = '';
    try {
      var blob = await (await fetch(url)).blob();
      id = B.saveOpen(T, nama || 'MochiLyn', mime || blob.type || '');
      if (!id) throw new Error('tidak bisa membuat berkas');
      var STEP = 3 * 256 * 1024;   // kelipatan 3 byte -> base64 tanpa padding di tengah
      for (var p = 0; p < blob.size; p += STEP) {
        if (!B.saveChunk(T, id, await baca(blob, p, Math.min(blob.size, p + STEP)))) throw new Error('gagal menulis');
      }
      var lok = B.saveClose(T, id, true);
      B.toast(T, 'Tersimpan: ' + lok);
    } catch (e) {
      if (id) B.saveClose(T, id, false);
      B.toast(T, 'Unduhan gagal');
    }
  };

  // 3) Mesin catur native (C++): ganti ctThink milik catur.js setelah halaman dimuat; gagal -> mesin JavaScript bawaan
  var antri = {}, seq = 0;
  window.__mochiChess = function (id, hasil) { var f = antri[id]; if (f) { delete antri[id]; f(hasil); } };
  window.addEventListener('load', function () {
    try {
      if (!B.chessReady(T) || typeof window.ctThink !== 'function' || !window.Catur || !window.Catur.LV) return;
      var asli = window.ctThink, LV = window.Catur.LV;
      window.ctThink = function (req) {
        var L = LV[req.level] || LV.normal, moves = req.moves || [];
        if (req.book && req.book.length && Math.random() < L.book) {   // buku pembuka tetap di JS
          var c = req.book.map(function (u) { return { u: u, w: Math.exp(((req.bonus && req.bonus[u]) || 0) / 25) }; });
          var t = c.reduce(function (a, x) { return a + x.w; }, 0) * Math.random(), pilih = c[0].u;
          for (var i = 0; i < c.length; i++) { t -= c[i].w; if (t <= 0) { pilih = c[i].u; break; } }
          return Promise.resolve({ uci: pilih, jenis: 'buku' });
        }
        return new Promise(function (res) {
          var id = ++seq, selesai = false;
          var fallback = function () { if (selesai) return; selesai = true; delete antri[id]; try { B.chessStop(T); } catch (e) { /* abaikan */ } Promise.resolve(asli(req)).then(res); };
          var timer = setTimeout(fallback, Math.min(L.time, req.time || 1e9) + 12000);
          antri[id] = function (h) {
            if (selesai) return; selesai = true; clearTimeout(timer);
            var p = String(h || '').split('|');
            if (!p[0]) { selesai = false; return fallback(); }
            res({ uci: p[0], skor: +p[1] || 0, depth: +p[2] || 0, nodes: +p[3] || 0, jenis: p[4] || 'cari' });
          };
          var bonus = Object.keys(req.bonus || {}).map(function (k) { return k + ':' + Math.round(req.bonus[k]); }).join(' ');
          try {
            B.chessThink(T, id, req.start || '', moves.join(' '), L.depth, Math.min(L.time, req.time || 1e9), L.noise, L.lengah, req.level === 'easy', bonus);
          } catch (e) { fallback(); }
        });
      };
    } catch (e) { /* tetap pakai mesin JavaScript */ }
  });
})();
