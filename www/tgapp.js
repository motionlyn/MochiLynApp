/* TELEGRAM MINI APP (v108): website dibuka penuh di dalam Telegram lewat tombol menu "App" bot @MochiLyn_bot (atau /app).
   - Telegram menaruh data peluncuran di URL hash (#tgWebAppData=...). Router website memakai hash, jadi data itu disimpan dulu ke sessionStorage
     (tempat yang dibaca SDK Telegram) lalu hash dibersihkan SEBELUM app.js jalan. Jadi website tetap membuka Beranda seperti biasa.
   - SDK Telegram dimuat hanya kalau dibuka dari Telegram. Di browser biasa file ini tidak melakukan apa-apa.
   - Login tetap seperti biasa di dalam Mini App (tombol Chat / Owner); sesinya tersimpan di Telegram. */
(function () {
  try {
    var dec = function (s) { try { return decodeURIComponent(String(s).replace(/\+/g, '%20')); } catch (e) { return s; } };
    var hash = (location.hash || '').replace(/^#/, '');
    var fromHash = /(^|&)tgWebApp(Data|Version|Platform)=/.test(hash);
    var KEY = '__telegram__initParams';
    var stored = null;
    try { stored = sessionStorage.getItem(KEY); } catch (e) { /* abaikan */ }
    var inTg = fromHash || !!stored || /Telegram/i.test(navigator.userAgent || '');
    if (!inTg) return;
    if (fromHash) {
      var p = {};
      hash.split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('='); p[dec(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : dec(kv.slice(i + 1)); });
      try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* abaikan */ }
      history.replaceState(null, '', location.pathname + location.search); // hash bersih sebelum router jalan
    }
    document.documentElement.classList.add('in-tg');
    var s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-web-app.js';
    s.async = true;
    s.onload = function () {
      try {
        var w = window.Telegram && window.Telegram.WebApp; if (!w) return;
        w.ready(); w.expand();
        try { if (w.disableVerticalSwipes) w.disableVerticalSwipes(); } catch (e) { /* abaikan */ }
      } catch (e) { /* abaikan */ }
    };
    document.head.appendChild(s);
  } catch (e) { /* jangan pernah menghalangi website */ }
})();
