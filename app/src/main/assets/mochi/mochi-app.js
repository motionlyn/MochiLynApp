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

  // 2) Unduhan blob:/data: -> Download/MochiLynFile (potongan base64 ke bridge)
  function baca(blob, awal, akhir) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result), i = s.indexOf(','); ok(i >= 0 ? s.slice(i + 1) : ''); };
      r.onerror = function () { no(r.error); };
      r.readAsDataURL(blob.slice(awal, akhir));
    });
  }
  async function simpanBlob(blob, nama, mime) {
    var id = '';
    try {
      id = B.saveOpen(T, nama || 'MochiLyn', mime || blob.type || '');
      if (!id) throw new Error('tidak bisa membuat berkas');
      try { B.saveTotal(T, id, blob.size); } catch (e) { /* abaikan */ }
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
  }
  // Konfirmasi sebelum unduh ("Yakin atau tidak jadi")
  function tanya(nama, ya, tidak) {
    var m0 = document.getElementById('mochiAsk'); if (m0) m0.remove();
    var m = el('<div id="mochiAsk" class="mu-bg" role="dialog" aria-modal="true" aria-label="Unduh file"><div class="mu-box"><h3>Unduh file ini?</h3><p class="mu-fn"></p>' +
      '<p class="mu-note">Disimpan di Download/MochiLynFile.</p><div class="mu-btns"><button type="button" class="btn" data-a="ya">Ya, unduh</button><button type="button" class="mini" data-a="batal">Batal</button></div></div></div>');
    m.querySelector('.mu-fn').textContent = nama;
    document.body.appendChild(m);
    m.addEventListener('click', function (e) {
      if (e.target === m) { m.remove(); if (tidak) tidak(); return; }
      var b = e.target.closest('button[data-a]'); if (!b) return;
      m.remove(); if (b.dataset.a === 'ya') ya(); else if (tidak) tidak();
    });
  }
  // blob:/data:/berkas situs: ambil isinya SEKARANG (sebelum situs sempat mencabut blob-nya), simpan setelah pengguna setuju
  window.__mochiBlob = function (url, nama, mime) {
    var nm = nama || 'MochiLyn', p = fetch(url).then(function (r) { return r.blob(); });
    p.catch(function () { /* ditangani saat disimpan */ });
    tanya(nm, function () { p.then(function (b) { return simpanBlob(b, nm, mime); }).catch(function () { B.toast(T, 'Unduhan gagal'); }); });
  };

  // 2b) <a download="nama">: WebView tidak meneruskan nama berkas ke aplikasi (hanya blob:uuid) -> tangani sendiri supaya nama asli terpakai
  function tanganiUnduh(a) {
    try {
      var h = a.href || '', n = a.getAttribute('download');
      if (n === null || !h) return false;
      if (/^(blob:|data:)/i.test(h) || h.indexOf(location.origin + '/') === 0) { window.__mochiBlob(h, n || h.split('?')[0].split('/').pop() || 'MochiLyn', a.type || ''); return true; }
      if (/^https?:/i.test(h)) { var nm = n || h.split('?')[0].split('/').pop() || 'MochiLyn', ty = a.type || ''; tanya(nm, function () { B.saveUrl(T, h, nm, ty); }); return true; }
    } catch (e) { /* biarkan perilaku bawaan */ }
    return false;
  }
  var klikAsli = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (tanganiUnduh(this)) return; return klikAsli.apply(this, arguments); };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (a && tanganiUnduh(a)) { e.preventDefault(); e.stopPropagation(); }
  }, true);


  // 2e) Unduhan anime: streaming native ke Download/MochiLynFile/AnimeLynn + daftar / putar / hapus (dipakai website: animelyn.js & anprofil.js)
  (function () {
    var pend = {}, cur = '';
    window.__mochiDlProg = function (k, d, t) { var p = pend[k]; if (p && p.onP) { try { p.onP(d, t); } catch (e) { /* abaikan */ } } };
    window.__mochiDlEnd = function (k, ok, msg) {
      var p = pend[k]; if (!p) return; delete pend[k];
      p.res(ok ? { ok: true, nativ: true, lokasi: msg } : /dibatalkan/.test(msg) ? { batal: true } : { gagal: true, nativ: true, msg: msg });
    };
    window.mochiDl = {
      unduh: function (o) {
        return new Promise(function (res) {
          tanya(o.nama, function () {
            var k = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            cur = k; pend[k] = { res: res, onP: o.onP };
            try { B.dlStart(T, k, JSON.stringify(o.srcs || []), o.nama, o.sub || 'AnimeLynn'); }
            catch (e) { delete pend[k]; res({ gagal: true, nativ: true, msg: 'tidak bisa memulai' }); }
          }, function () { res({ batal: true }); });
        });
      },
      batal: function () { if (cur) { try { B.dlCancel(T, cur); } catch (e) { /* abaikan */ } } },
      buka: function () { try { return B.dlOpen(T, 'AnimeLynn'); } catch (e) { return false; } },
      list: function () { return new Promise(function (ok) { try { ok(JSON.parse(B.dlList(T, 'AnimeLynn') || '[]')); } catch (e) { ok([]); } }); },
      hapus: function (id) { try { return B.dlDelete(T, id, 'AnimeLynn'); } catch (e) { return false; } },
      putar: function (x) {
        try { if (B.dlPlay && B.dlPlay(T, x.id, x.name, 'AnimeLynn')) return; } catch (e) { /* pakai pemutar web */ }
        var m = el('<div class="mu-bg mu-vid" role="dialog" aria-modal="true" aria-label="Putar video"><div class="mu-box mu-vbox"><h3 class="mu-fn"></h3><video controls autoplay playsinline></video><div class="mu-btns"><button type="button" class="mini" data-a="x">Tutup</button></div></div></div>');
        m.querySelector('.mu-fn').textContent = x.name;
        var v = m.querySelector('video');
        v.src = location.origin + '/__dl/AnimeLynn/' + encodeURIComponent(x.id) + '/' + encodeURIComponent(x.name) + '?k=' + T;
        m.addEventListener('click', function (e) {
          if (e.target === m || e.target.closest('[data-a="x"]')) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (er) { /* abaikan */ } m.remove(); }
        });
        document.body.appendChild(m);
      }
    };
  })();

  // 2c) Tekan-tahan: tanpa menu konteks / seret tautan (kolom isian tetap normal)
  document.addEventListener('contextmenu', function (e) { var t = e.target; if (!(t && t.closest && t.closest('input,textarea,[contenteditable=""],[contenteditable="true"]'))) e.preventDefault(); }, true);
  document.addEventListener('dragstart', function (e) { e.preventDefault(); }, true);

  // 2d) Warna status bar / bilah navigasi mengikuti tema situs
  var barLalu = '';
  function hex(c) { var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c || ''); if (!m || (m[4] !== undefined && +m[4] === 0)) return ''; return '#' + [1, 2, 3].map(function (i) { return ('0' + (+m[i]).toString(16)).slice(-2); }).join(''); }
  function sinkronBar() {
    try {
      var c = (document.body && hex(getComputedStyle(document.body).backgroundColor)) || hex(getComputedStyle(document.documentElement).backgroundColor);
      if (!c) { var mt = document.querySelector('meta[name="theme-color"]'); c = mt ? mt.getAttribute('content') : ''; }
      if (/^#[0-9a-f]{6}$/i.test(c) && c !== barLalu) { barLalu = c; B.barColor(T, c); }
    } catch (e) { /* abaikan */ }
  }
  // warna tema untuk layar asli (Unduhan & pemutar)
  var temaLalu = '', probe = null;
  function warnaVar(v) { if (!probe) { probe = document.createElement('i'); probe.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;pointer-events:none'; (document.body || document.documentElement).appendChild(probe); } probe.style.color = ''; probe.style.color = 'var(' + v + ')'; return hex(getComputedStyle(probe).color); }
  function sinkronTema() {
    try {
      var a = [warnaVar('--bg'), warnaVar('--ink'), warnaVar('--card'), warnaVar('--focus')], k = a.join();
      if (a.every(function (x) { return /^#[0-9a-f]{6}$/i.test(x); }) && k !== temaLalu) { temaLalu = k; B.tema(T, a[0], a[1], a[2], a[3]); }
    } catch (e) { /* abaikan */ }
  }
  setInterval(sinkronTema, 1500); window.addEventListener('load', sinkronTema);
  setInterval(sinkronBar, 1200); window.addEventListener('load', sinkronBar); document.addEventListener('DOMContentLoaded', sinkronBar);

  // "Pasang aplikasi" (PWA) tidak berlaku di dalam aplikasi: sembunyikan tombol + judul bagiannya
  function sembunyiPwa() {
    document.querySelectorAll('[data-pwa]').forEach(function (b) {
      var l = b.closest('.hmb-list'), h = l && l.previousElementSibling;
      if (l) l.style.display = 'none'; else b.style.display = 'none';
      if (h && h.classList && h.classList.contains('hmb-sec')) h.style.display = 'none';
    });
  }

  // 4) Tombol "Update aplikasi" di menu Pintasan: versi saat ini, versi terbaru (GitHub Releases), unduh + pasang, muat ulang data situs
  var info = {}; try { info = JSON.parse(B.appInfo(T) || '{}'); } catch (e) { /* abaikan */ }
  var rilis = null, cekSedang = false, prog = null;   // prog: status unduhan APK dari aplikasi
  function el(h) { var d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nomor(v) { var m = /(\d+)$/.exec(String(v || '')); return m ? +m[1] : 0; }
  function adaBaru() { return !!(rilis && rilis.ok && nomor(rilis.versi) > nomor(info.versi)); }
  function labelMenu() { return !rilis ? 'v' + (info.versi || '?') : !rilis.ok ? 'v' + (info.versi || '?') : adaBaru() ? 'v' + info.versi + ' → v' + rilis.versi : 'terbaru'; }
  function segarkanEntri() { document.querySelectorAll('[data-mochi-upd] small').forEach(function (s) { s.textContent = labelMenu(); }); document.querySelectorAll('[data-mochi-upd]').forEach(function (a) { a.classList.toggle('baru', adaBaru()); }); }
  function mb(b) { b = +b || 0; return b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB'; }
  var dat = null, datSedang = false;
  function dataKini() { return dat || { aktif: info.situs || '', dimuat: info.dimuat || info.situs || '', siap: !!(info.dimuat && info.situs && info.dimuat !== info.situs), galat: '' }; }
  function isiModal() {
    var m = document.getElementById('mochiUpd'); if (!m) return;
    var terbaru = cekSedang ? 'memeriksa…' : !rilis ? '-' : !rilis.ok ? 'gagal memeriksa' + (rilis.m ? ' (' + rilis.m + ')' : ' (cek internet)') : 'v' + rilis.versi + (adaBaru() ? '  ·  tersedia' : '  ·  sudah terbaru');
    m.querySelector('.mu-now').textContent = 'v' + (info.versi || '?');
    m.querySelector('.mu-new').textContent = terbaru;
    var dk = dataKini();
    m.querySelector('.mu-site').textContent = datSedang ? 'memeriksa…' : dk.galat ? 'gagal memeriksa (' + dk.galat + ')' : dk.siap ? (dk.dimuat || '?') + ' → ' + dk.aktif + '  ·  siap dimuat' : (dk.aktif || '-') + '  ·  terbaru';
    var dd = m.querySelector('[data-a=data]'); dd.disabled = datSedang; dd.textContent = datSedang ? 'Memeriksa data…' : dk.siap ? 'Muat data baru (' + dk.aktif + ')' : 'Update data situs';
    var sibuk = !!(prog && prog.s === 'unduh');
    var u = m.querySelector('[data-a=unduh]'); u.disabled = !adaBaru() || cekSedang || sibuk;
    u.textContent = sibuk ? 'Mengunduh… ' + (prog.p >= 0 ? prog.p + '%' : '') : prog && prog.s === 'gagal' ? 'Coba unduh lagi' : adaBaru() ? 'Unduh & pasang v' + rilis.versi : 'Unduh & pasang';
    m.querySelector('[data-a=cek]').disabled = cekSedang || sibuk;
    var pb = m.querySelector('.mu-prog'), pt = m.querySelector('.mu-ptxt');
    pb.hidden = pt.hidden = !prog;
    if (prog) {
      var bar = pb.firstElementChild;
      bar.style.width = (prog.s === 'selesai' || prog.s === 'izin' ? 100 : Math.max(0, prog.p)) + '%';
      pb.classList.toggle('ind', prog.s === 'unduh' && prog.p < 0);
      pt.textContent = prog.s === 'unduh' ? (prog.p >= 0 ? prog.p + '%  ·  ' + mb(prog.d) + ' / ' + mb(prog.t) : 'Mengunduh… ' + mb(prog.d))
        : prog.s === 'selesai' ? 'Unduhan selesai. Ikuti layar pemasang Android untuk memasang.'
        : prog.s === 'izin' ? 'Aktifkan "Izinkan dari sumber ini" untuk MochiLyn App, lalu kembali ke aplikasi; pemasangan lanjut otomatis.'
        : 'Unduhan gagal' + (prog.m ? ': ' + prog.m : '') + '.';
    }
  }
  window.__mochiData = function (r) { datSedang = false; dat = r || null; isiModal(); };
  window.__mochiUpdProg = function (p) { prog = p || null; isiModal(); };
  window.__mochiUpd = function (r) { cekSedang = false; rilis = r || { ok: false }; segarkanEntri(); isiModal(); };
  function cek() { if (cekSedang) return; cekSedang = true; isiModal(); try { B.checkApp(T); } catch (e) { window.__mochiUpd({ ok: false }); } }
  function cekDataTombol(muat) { if (datSedang) return; datSedang = true; isiModal(); try { B.checkData(T, muat); } catch (e) { window.__mochiData({ aktif: info.situs || '', dimuat: info.dimuat || '', siap: false, galat: 'tidak bisa memeriksa' }); } }
  function bukaModal() {
    var m = document.getElementById('mochiUpd'); if (m) m.remove();
    m = el('<div id="mochiUpd" class="mu-bg" role="dialog" aria-modal="true" aria-label="Update aplikasi"><div class="mu-box"><h3>Update aplikasi</h3>' +
      '<dl><dt>Versi saat ini</dt><dd class="mu-now"></dd><dt>Versi terbaru</dt><dd class="mu-new"></dd><dt>Data situs</dt><dd class="mu-site"></dd></dl>' +
      '<div class="mu-prog" hidden><i></i></div><p class="mu-ptxt" hidden></p>' +
      '<p class="mu-note">Pembaruan diunduh dan dipasang langsung di aplikasi; progres juga tampil di notifikasi. Data situs (tampilan &amp; fitur) diperbarui terpisah dari website.</p>' +
      '<div class="mu-btns"><button type="button" class="btn" data-a="data">Update data situs</button>' +
      '<button type="button" class="btn" data-a="unduh" disabled>Unduh &amp; pasang</button>' +
      '<button type="button" class="mini" data-a="cek">Cek lagi</button><button type="button" class="mini" data-a="tutup">Tutup</button></div></div></div>');
    document.body.appendChild(m);
    m.addEventListener('click', function (e) {
      if (e.target === m) return m.remove();
      var b = e.target.closest('button[data-a]'); if (!b) return;
      var a = b.dataset.a;
      if (a === 'tutup') m.remove();
      else if (a === 'cek') { cek(); cekDataTombol(false); }
      else if (a === 'data') cekDataTombol(true);
      else if (a === 'unduh' && adaBaru()) { prog = { s: 'unduh', p: 0, d: 0, t: 0 }; isiModal(); try { B.downloadApp(T, rilis.url); } catch (x) { prog = { s: 'gagal', p: 0, d: 0, t: 0, m: 'tidak bisa memulai' }; isiModal(); } }
    });
    isiModal(); cek(); cekDataTombol(false);
  }
  var sisip = false;
  function pasangEntri() {
    if (sisip) return; sisip = true;
    requestAnimationFrame(function () {
      sisip = false;
      sembunyiPwa();
      if (document.querySelector('[data-mochi-upd]')) return;
      var sv = document.querySelector('.hmb-it[data-sv]'), daftar = null;
      if (!sv) {
        var ss = document.querySelectorAll('.hmb-sec'); for (var i = 0; i < ss.length && !daftar; i++) if (/pintasan/i.test(ss[i].textContent)) daftar = ss[i].nextElementSibling;
        if (!daftar) { var ls = document.querySelectorAll('#hmbBody .hmb-list'); daftar = ls.length ? ls[ls.length - 1] : null; }   // menu terbuka tapi tanpa Pintasan: taruh di daftar terakhir
        if (!daftar) return;
      }
      var a = el('<button type="button" class="hmb-it hmb-upd" data-mochi-upd="1"><span class="hmb-ic">⬆</span>Update aplikasi <small></small></button>');
      a.onclick = function () { var c = document.getElementById('hmbClose') || document.querySelector('.hmb-x,[data-hmb-close]'); try { if (c) c.click(); } catch (e) { /* abaikan */ } setTimeout(bukaModal, 150); };
      if (sv) sv.insertAdjacentElement('afterend', a); else daftar.appendChild(a); segarkanEntri();
      if (!rilis && !cekSedang) cek();
    });
  }
  window.mochiBukaUpdate = bukaModal;
  new MutationObserver(pasangEntri).observe(document.documentElement, { childList: true, subtree: true });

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
