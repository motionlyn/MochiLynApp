/* CAPTCHA (v321): kode acak 5 angka berbentuk gambar (miring-miring + garis & titik pengacau), dipakai di Login dan Daftar.
   - Kode hanya ada di memori (tidak pernah ditulis ke halaman sebagai teks), sekali pakai, kedaluwarsa 3 menit.
   - Warna mengikuti tema situs (--ink, --card, --focus, --muted) dan digambar ulang otomatis kalau tema berganti.
   - 5x salah -> dikunci 30 detik.
   Pemakaian: const cap = capMount(elemenWadah); cap.show(true/false); const pesan = cap.cek(); (pesan kosong = lolos); cap.refresh(). */
'use strict';
(function () {
  const rnd = n => { const a = new Uint32Array(1); (self.crypto || window.msCrypto).getRandomValues(a); return a[0] % n; };
  const rf = (a, b) => a + rnd(10000) / 10000 * (b - a);
  const css = (v, d) => { try { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d; } catch (e) { return d; } };

  function buat() {
    const kode = Array.from({ length: 5 }, () => String(rnd(10))).join('');
    const huruf = kode.split('').map(ch => ({
      ch, rot: (rnd(2) ? 1 : -1) * rf(0.18, 0.55), skew: (rnd(2) ? 1 : -1) * rf(0.15, 0.5),
      size: Math.round(rf(34, 44)), dy: rf(-6, 6), dx: rf(-3, 3), tebal: rnd(3) > 0
    }));
    const kurva = Array.from({ length: 6 }, () => ({ p: Array.from({ length: 6 }, () => [rf(0, 1), rf(0, 1)]), w: rf(1, 2.2), a: rf(0.35, 0.7), w2: rnd(2) }));
    const titik = Array.from({ length: 70 }, () => ({ x: rf(0, 1), y: rf(0, 1), r: rf(0.6, 1.8), a: rf(0.2, 0.6) }));
    return { kode, huruf, kurva, titik, t: Date.now() };
  }

  function gambar(cv, c) {
    const W = 220, H = 70, dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    const ink = css('--ink', '#3A0F2E'), card = css('--card', '#fff'), acc = css('--focus', '#B0127F'), mut = css('--muted', '#7A4B6C'), tag = css('--tag', '#FF9AD5');
    x.fillStyle = card; x.fillRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, tag); g.addColorStop(1, acc);
    x.globalAlpha = 0.16; x.fillStyle = g; x.fillRect(0, 0, W, H); x.globalAlpha = 1;
    // garis pengacau di belakang
    c.kurva.forEach(k => {
      x.strokeStyle = k.w2 ? acc : mut; x.globalAlpha = k.a * 0.8; x.lineWidth = k.w; x.beginPath();
      x.moveTo(k.p[0][0] * W, k.p[0][1] * H); x.bezierCurveTo(k.p[1][0] * W, k.p[1][1] * H, k.p[2][0] * W, k.p[2][1] * H, k.p[3][0] * W, k.p[3][1] * H); x.stroke();
    });
    x.globalAlpha = 1;
    // angka
    const sl = W / 5;
    c.huruf.forEach((h, i) => {
      x.save();
      x.translate(sl * i + sl / 2 + h.dx + 2, H / 2 + h.dy);
      x.rotate(h.rot); x.transform(1, 0, h.skew, 1, 0, 0);
      x.font = (h.tebal ? '800 ' : '600 ') + h.size + 'px "Archivo", Arial, sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = 2.4; x.strokeStyle = card; x.strokeText(h.ch, 0, 0);
      x.fillStyle = ink; x.fillText(h.ch, 0, 0);
      x.restore();
    });
    // garis di depan angka + titik
    c.kurva.slice(0, 3).forEach(k => {
      x.strokeStyle = ink; x.globalAlpha = 0.55; x.lineWidth = k.w; x.beginPath();
      x.moveTo(0, k.p[4][1] * H); x.bezierCurveTo(k.p[5][0] * W, k.p[0][1] * H, k.p[2][0] * W, k.p[3][1] * H, W, k.p[1][1] * H); x.stroke();
    });
    c.titik.forEach(d => { x.globalAlpha = d.a; x.fillStyle = d.x > 0.5 ? ink : acc; x.beginPath(); x.arc(d.x * W, d.y * H, d.r, 0, 6.2832); x.fill(); });
    x.globalAlpha = 1;
  }

  window.capMount = function (host) {
    host.classList.add('cap-wrap');
    host.innerHTML = '<div class="cap"><span class="cap-lbl">Verifikasi: masukkan 5 angka pada gambar</span>'
      + '<div class="cap-row"><canvas class="cap-cv" role="img" aria-label="Gambar kode verifikasi 5 angka"></canvas>'
      + '<button type="button" class="mini cap-re" aria-label="Ganti gambar">↻</button></div>'
      + '<input class="cap-in" inputmode="numeric" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="5" placeholder="5 angka" aria-label="Kode verifikasi"></div>';
    const cv = host.querySelector('.cap-cv'), inp = host.querySelector('.cap-in'), re = host.querySelector('.cap-re');
    let c = buat(), salah = 0, kunci = 0, sig = '';
    const sigNow = () => css('--ink', '') + css('--card', '') + css('--focus', '') + css('--muted', '') + css('--tag', '');
    const gb = () => { sig = sigNow(); gambar(cv, c); };
    const baru = () => { c = buat(); inp.value = ''; gb(); };
    re.onclick = () => { baru(); inp.focus(); };
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 5); });
    gb();
    // ikut tema: gambar ulang kalau warna berubah; kode kedaluwarsa setelah 3 menit
    setInterval(() => {
      if (!host.isConnected) return;
      if (Date.now() - c.t > 180000) baru(); else if (sigNow() !== sig) gb();
    }, 1500);
    try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(gb, 60)); } catch (e) { /* abaikan */ }
    return {
      show(b) { host.hidden = !b; if (b) gb(); },
      refresh: baru,
      cek() {
        const s = Math.ceil((kunci - Date.now()) / 1000);
        if (s > 0) return 'Terlalu banyak kode salah. Coba lagi ' + s + ' detik.';
        const v = inp.value.trim();
        if (v.length !== 5) { return 'Masukkan 5 angka pada gambar verifikasi.'; }
        const ok = v === c.kode && Date.now() - c.t <= 180000;
        baru();                      // kode sekali pakai
        if (ok) { salah = 0; return ''; }
        if (++salah >= 5) { salah = 0; kunci = Date.now() + 30000; return 'Kode salah 5 kali. Dikunci 30 detik.'; }
        return 'Kode verifikasi salah. Gambar sudah diganti, coba lagi.';
      }
    };
  };
})();
