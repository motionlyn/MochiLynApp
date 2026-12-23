/* BANNER PROFIL (v245): gambar di dalam kartu profil (☰ > Profil). File di CDN Zass, link disimpan lewat banner-setup.sql.
   Memakai: rpc, tokenNow, myUid (app.js), esrUpload (esrgan.js). */
'use strict';
(() => {
  const OK = /^https:\/\/([a-z0-9-]+\.)*zass\.in\/[A-Za-z0-9._~%/?=&-]+$/;
  const key = () => 'bn:' + myUid();
  const baca = () => { try { const u = localStorage.getItem(key()) || ''; return OK.test(u) ? u : ''; } catch (e) { return ''; } };
  const tulis = (k, u) => { try { localStorage.setItem(k, u); } catch (e) { /* abaikan */ } };
  const $q = s => document.querySelector('#menuDlg ' + s);
  const pesan = t => { const m = $q('#bnMsg'); if (m) m.textContent = t; };

  function gambar() {
    const card = $q('.hmb-pcard'); if (!card) return;
    const url = baca(); let img = card.querySelector('.bn-img');
    if (url) {
      if (!img) { img = new Image(); img.className = 'bn-img'; img.alt = 'Banner profil'; card.prepend(img); }
      if (img.getAttribute('src') !== url) img.src = url;
    } else if (img) img.remove();
    card.classList.toggle('has-bn', !!url);
    const del = $q('[data-bn="hapus"]'); if (del) del.hidden = !url;
  }
  window.bnSegar = async () => {
    gambar();
    const k = key();
    try { const r = await rpc('chat_banner_get', { p_token: tokenNow() }); if (r && r.ok) { tulis(k, r.banner); if (k === key()) gambar(); } } catch (e) { /* SQL belum dijalankan / offline */ }
  };

  async function simpan(url, k) {
    const r = await rpc('chat_banner_set', { p_token: tokenNow(), p_url: url });
    if (!r || !r.ok) { const e = new Error(); e.userMsg = r && r.error === 'sesi_habis' ? 'Sesi habis, masuk lagi.' : 'Link dari CDN ditolak database.'; throw e; }
    tulis(k, url); gambar();
  }
  /* foto dikecilkan (lebar maks 1280 px) supaya ringan; GIF dikirim apa adanya supaya tetap gerak */
  async function siapkan(f) {
    if (f.type === 'image/gif') {
      if (f.size > 5 * 1024 * 1024) { const e = new Error(); e.userMsg = 'GIF maksimal 5 MB.'; throw e; }
      return [f, 'banner.gif'];
    }
    const u = URL.createObjectURL(f);
    try {
      const im = new Image(); im.src = u; await im.decode();
      const s = Math.min(1, 1280 / im.naturalWidth, 1280 / im.naturalHeight);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.86));
      if (!b) throw new Error();
      return [b, 'banner.jpg'];
    } catch (e) { const x = new Error(); x.userMsg = 'Gambar tidak bisa dibaca. Pakai JPG, PNG, WebP, atau GIF.'; throw x; }
    finally { URL.revokeObjectURL(u); }
  }
  let sibuk = false;
  async function kerjakan(fn, selesai) {
    if (sibuk) return; sibuk = true;
    try { await fn(); pesan(selesai); }
    catch (e) { pesan(e.userMsg || 'Gagal menyimpan. Pastikan banner-setup.sql sudah dijalankan.'); }
    finally { sibuk = false; }
  }

  const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'; input.hidden = true;
  document.body.appendChild(input);
  input.onchange = () => {
    const f = input.files[0]; input.value = ''; if (!f) return;
    const k = key();
    kerjakan(async () => {
      const [blob, nama] = await siapkan(f);
      pesan('Mengunggah ke CDN Zass…');
      let url;
      try { url = await esrUpload(blob, nama); }
      catch (e) { if (nama === 'banner.gif') e.userMsg = 'GIF gagal diunggah. Owner: deploy ulang Edge Function esrgan-upload (v245).'; throw e; }
      if (k !== key()) return;
      await simpan(url, k);
    }, 'Banner terpasang ✓');
  };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#menuDlg [data-bn]'); if (!b) return;
    if (b.dataset.bn === 'pilih') input.click();
    else kerjakan(() => simpan('', key()), 'Banner dihapus.');
  });
})();
