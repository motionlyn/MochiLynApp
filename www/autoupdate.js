/* NOTIF UPDATE OTOMATIS (v252): kalau ada versi website baru, muncul kartu "Versi baru tersedia" lalu halaman memuat ulang otomatis setelah 10 detik.
   Tombol: "Perbarui sekarang" (langsung). Tidak ada tombol "Nanti": pembaruan wajib supaya perbaikan bug tidak tertunda.
   Deteksi versi baru:
   1) Upload zip lewat menu Owner (⋮ > Upload website.zip): halaman bertanya ke service worker versi aktif tiap 60 detik (dan saat tab dibuka lagi) dan membandingkannya dengan versi yang sedang tampil (window.__SITE_OV).
   2) Deploy langsung ke hosting (sw.js berubah): registration.update() tiap 5 menit; begitu service worker baru aktif, kartu muncul.
   File ini tidak mengubah updater.js / sw.js (keduanya dilindungi dan tidak ikut tertimpa zip). */
(() => {
  'use strict';
  if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || location.hostname === 'localhost')) return;
  const DETIK = 10, cur = window.__SITE_OV, adaSW = !!navigator.serviceWorker.controller;
  let kartu = null, timer = 0, sisa = 0;

  function css() {
    if (document.getElementById('auCss')) return;
    const s = document.createElement('style'); s.id = 'auCss';
    s.textContent = `#auBox{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:10000;max-width:460px;margin:0 auto;background:var(--card,#fff);color:var(--ink,#111);border:2px solid var(--ink,#111);border-radius:12px;box-shadow:3px 3px 0 var(--ink,#111);padding:12px 14px;display:grid;gap:8px;font-weight:700}
#auBox b{font-size:1rem}#auBox .au-t{font-weight:600;font-size:.9rem}
#auBox .au-bar{height:8px;border:2px solid var(--ink,#111);border-radius:99px;overflow:hidden;background:var(--bg,#eee)}
#auBox .au-bar i{display:block;height:100%;width:100%;background:var(--focus,#2a7);transform-origin:left;transition:transform 1s linear}
#auBox .au-r{display:flex;gap:8px;flex-wrap:wrap}`;
    document.head.appendChild(s);
  }
  function tutup() { clearInterval(timer); timer = 0; if (kartu) { kartu.remove(); kartu = null; } }
  function muat() { tutup(); try { sessionStorage.removeItem('siteOvTry'); } catch (e) { /* abaikan */ } location.reload(); }
  function tampil(id) {
    if (kartu) return;
    css(); kartu = document.createElement('div'); kartu.id = 'auBox'; kartu.setAttribute('role', 'status'); kartu.setAttribute('aria-live', 'polite');
    kartu.innerHTML = '<b>🔄 Versi baru tersedia</b><div class="au-t" id="auT"></div><div class="au-bar"><i id="auI"></i></div><div class="au-r"><button type="button" class="btn" id="auNow">Perbarui sekarang</button></div>';
    document.body.appendChild(kartu); sisa = DETIK;
    const t = () => { const e = document.getElementById('auT'), i = document.getElementById('auI'); if (e) e.textContent = `Website akan diperbarui otomatis dalam ${sisa} detik…`; if (i) i.style.transform = `scaleX(${sisa / DETIK})`; };
    t();
    document.getElementById('auNow').onclick = muat;
    timer = setInterval(() => { sisa--; if (sisa <= 0) return muat(); t(); }, 1000);
  }

  /* 1) versi hasil upload zip (override di Supabase) */
  function cek() {
    const sw = navigator.serviceWorker.controller; if (!sw || document.hidden) return;
    const ch = new MessageChannel(); let selesai = false;
    ch.port1.onmessage = e => { selesai = true; const d = e.data || {}; if (d.bypass || d.id == null || d.id === cur) return; tampil(d.id); };
    try { sw.postMessage({ type: 'check' }, [ch.port2]); } catch (e) { /* abaikan */ }
    setTimeout(() => { if (!selesai) try { ch.port1.close(); } catch (e) { /* abaikan */ } }, 8000);
  }
  /* 2) service worker baru (deploy langsung ke hosting) */
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (adaSW) tampil('sw' + Date.now()); });
  navigator.serviceWorker.ready.then(reg => {
    setInterval(() => { if (!document.hidden) reg.update().catch(() => {}); }, 5 * 60000);
  }).catch(() => {});

  setTimeout(cek, 15000);
  setInterval(cek, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(cek, 800); });
})();
