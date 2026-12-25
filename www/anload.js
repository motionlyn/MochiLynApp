/* v80: layar loading singkat bergambar maskot saat membuka AnimeLynn (#anime...).
   Tampil sekali tiap masuk dari luar AnimeLynn (atau saat halaman dibuka langsung di AnimeLynn); pindah antar halaman AnimeLynn tidak memunculkannya lagi.
   Hilang otomatis begitu isi halaman siap DAN gambar yang terlihat (poster, banner, foto profil) sudah tampil (minimal 0,9 detik agar tidak berkedip, maksimal 5 detik). Gambar: img/maskot-load.webp (v320: animasi maskot, latar transparan, hijau chroma-key sudah dibuang). */
'use strict';
(function () {
  const isAn = h => /^#(anime|manga)(\/|$)/.test(h);
  let was = false, timer = 0;
  function hide(d) {
    clearInterval(timer); timer = 0;
    d.classList.add('out'); document.body.classList.remove('an-loading');
    setTimeout(() => d.remove(), 400);
  }
  /* v82: gambar yang sedang terlihat di layar harus sudah selesai dimuat (poster, banner, foto profil) */
  function imgsReady(ani) {
    const vis = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0; };
    for (const im of ani.querySelectorAll('img.an-pi, img.an-pf-bg, .ava img')) if (!im.complete && vis(im)) return false;
    for (const a of ani.querySelectorAll('.ava[data-uid]')) {
      if (a.querySelector('img') || !vis(a)) continue;
      const u = +a.dataset.uid;
      if (u >= 0 && typeof ppBusy !== 'undefined' && ppBusy.has(u)) return false;   // fotonya sedang diambil
    }
    return true;
  }
  function show() {
    if (document.getElementById('anLoad')) return;
    const d = document.createElement('div');
    d.id = 'anLoad'; d.className = 'an-load'; d.setAttribute('role', 'status'); d.setAttribute('aria-label', 'Memuat MochiLyn');
    d.innerHTML = '<img class="an-load-m" src="img/maskot-load.webp?v=320" alt="" width="230" height="244"><div class="an-load-g"><div class="an-load-bar" aria-hidden="true"><span></span></div><p class="an-load-t">Memuat<span>.</span><span>.</span><span>.</span></p></div><p class="an-load-n">MochiLyn</p>';
    document.body.appendChild(d); document.body.classList.add('an-loading');
    const t0 = Date.now();
    timer = setInterval(() => {
      const el = Date.now() - t0, ani = document.querySelector('.ani');
      if (el >= 5000 || (el >= 900 && ani && !/Memuat/.test(ani.textContent) && imgsReady(ani))) hide(d);
    }, 120);
  }
  const sync = () => { const on = isAn(location.hash); if (on && !was) show(); was = on; };
  window.addEventListener('hashchange', sync);
  sync();
})();
