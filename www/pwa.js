/* Pasang sebagai aplikasi (PWA): daftar service worker. Tombol "Pasang aplikasi" ada di menu ☰ (kiri atas) > tab Fitur (v155), bukan lagi mengambang.
   Android Chrome: terpasang seperti aplikasi (ikon di layar utama, tanpa bilah alamat, layar tidak penuh).
   Dipakai menu.js lewat window.pwaBisa() (perlu ditampilkan?) dan window.pwaPasang() (jalankan pemasangan / tampilkan petunjuk). */
(() => {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let ev = null, done = false;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e; });
  window.addEventListener('appinstalled', () => { ev = null; done = true; });
  window.pwaBisa = () => !standalone && !done;
  window.pwaPasang = async () => {
    if (ev) { const p = ev; ev = null; p.prompt(); try { await p.userChoice; } catch (e) { /* abaikan */ } return; }
    const old = document.querySelector('.pwa-tip'); if (old) old.remove();
    const t = document.createElement('div'); t.className = 'pwa-tip';
    t.textContent = ios ? 'iPhone/iPad: buka di Safari, ketuk tombol Bagikan, lalu "Tambah ke Layar Utama".' : 'Buka menu browser (titik tiga), lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama".';
    document.body.appendChild(t); setTimeout(() => t.remove(), 7000);
  };
})();
