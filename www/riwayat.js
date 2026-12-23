/* RIWAYAT HASIL (v43, diubah v46): dipakai menu Upscaling WebGL dan Video/Foto Efisien.
   - Setiap hasil OTOMATIS masuk riwayat di browser pengguna (IndexedDB). Aman selama pengguna tidak menghapus data / cache situs ini.
   - Upload ke DropToCDN TIDAK otomatis: hasil <= 5 MB ditawari "Upload ke DropToCDN?" (Upload / Tidak perlu); bisa juga nanti dari tombol di riwayat.
     Hasil > 5 MB hanya di browser. Setelah diunggah, yang disimpan di riwayat hanya alamatnya.
   - Nama file: MochiLyn-Upscale-<kode_acak>.<ekstensi> dan MochiLyn-Efisien-<kode_acak>.<ekstensi>.
   Memakai: esc, $ (app.js), upCdn (upscale.js). */
'use strict';

const RW_CDN_MAX = 5 * 1024 * 1024;
const rwKode = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let k = ''; const r = new Uint8Array(6); (window.crypto || { getRandomValues: x => x.forEach((_, i) => { x[i] = Math.random() * 256; }) }).getRandomValues(r); r.forEach(n => { k += a[n % a.length]; }); return k; };
const rwNama = r => r.tipe === 'Real-ESRGAN' ? `MochiLyn_UpEsrgan_${r.kode || 'X'}.${r.ext}` : `MochiLyn-${r.tipe}${r.kode ? '-' + r.kode : ''}.${r.ext}`;   // contoh: MochiLyn-Upscale-K7M2QX.mp4
let rwP = null;
const rwDb = () => rwP || (rwP = new Promise((ok, no) => {
  const q = indexedDB.open('mochilyn-riwayat', 1);
  q.onupgradeneeded = () => { const s = q.result.createObjectStore('h', { keyPath: 'id', autoIncrement: true }); s.createIndex('tipe', 'tipe'); };
  q.onsuccess = () => ok(q.result); q.onerror = () => { rwP = null; no(q.error); };
}));
const rwTx = (mode, fn) => rwDb().then(db => new Promise((ok, no) => {
  const t = db.transaction('h', mode); const r = fn(t.objectStore('h'));
  t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('batal'));
}));
const rwAdd = rec => rwTx('readwrite', s => s.add(rec));
const rwList = tipe => rwTx('readonly', s => s.index('tipe').getAll(tipe)).then(a => (a || []).sort((x, y) => y.waktu - x.waktu));
const rwGet = id => rwTx('readonly', s => s.get(id));
const rwDel = id => rwTx('readwrite', s => s.delete(id));
const rwMB = n => n >= 1048576 ? (n / 1048576).toFixed(n > 10485760 ? 1 : 2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

const rwPut = rec => rwTx('readwrite', s => s.put(rec));
/* Simpan hasil ke riwayat (browser saja). Mengembalikan { pesan, rec } */
async function rwSimpan(tipe, blob, ext, meta, kode) {
  const rec = { tipe, ext, kode: kode || rwKode(), size: blob.size, waktu: Date.now(), info: (meta && meta.info) || '', cdn: '', blob };
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* abaikan */ }
  try { rec.id = await rwAdd(rec); return { pesan: 'Tersimpan di riwayat (browser ini). Aman selama data / cache situs ini tidak dihapus.', rec }; }
  catch (e) { return { pesan: '⚠ Tidak bisa menyimpan ke browser (penyimpanan penuh / dimatikan). Unduh hasilnya sekarang.', rec: null }; }
}
async function rwKeCdn(id) {
  const r = await rwGet(id); if (!r || !r.blob) throw new Error('Data hasil tidak ada lagi di browser.');
  if (r.size > RW_CDN_MAX) throw new Error('Lebih dari 5 MB, tidak bisa ke DropToCDN.');
  const url = await upCdn(r.blob, rwNama(r), false);
  r.cdn = url; r.blob = null; await rwPut(r); return url;
}
/* Pemberitahuan setelah hasil jadi: tawarkan upload ke DropToCDN (hanya <= 5 MB) */
function rwTawar(el, rec, tipe, histEl) {
  if (!el) return;
  if (!rec) { return; }
  if (rec.size > RW_CDN_MAX) { el.textContent = `Tersimpan di riwayat (browser ini). Ukuran ${rwMB(rec.size)} lebih dari 5 MB, jadi tidak bisa diunggah ke DropToCDN.`; return; }
  el.innerHTML = 'Tersimpan di riwayat (browser ini). <b>Upload ke DropToCDN?</b> (maks 5 MB) <button type="button" class="mini" data-a="y">Upload</button> <button type="button" class="mini" data-a="n">Tidak perlu</button>';
  el.onclick = async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    if (b.dataset.a === 'n') { el.textContent = 'Oke, hanya disimpan di browser ini. Kamu bisa upload nanti dari Riwayat.'; return; }
    el.textContent = 'Mengunggah ke DropToCDN…';
    try { const u = await rwKeCdn(rec.id); el.textContent = 'Terunggah ke DropToCDN: ' + u; rwRender(histEl, tipe); }
    catch (err) { el.innerHTML = '⚠ ' + esc((err && (err.userMsg || err.message)) || 'Gagal mengunggah.') + ' Hasil tetap aman di riwayat browser.'; }
  };
}
async function rwUnduh(r) {
  const nama = rwNama(r);
  let blob = r.blob;
  if (!blob && r.cdn) { try { const res = await fetch(r.cdn); if (res.ok) blob = await res.blob(); } catch (e) { /* CORS: buka tautan */ } }
  if (!blob) { window.open(r.cdn, '_blank', 'noopener'); return; }
  const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nama; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
async function rwRender(el, tipe) {
  if (!el) return;
  let list = [];
  try { list = await rwList(tipe); } catch (e) { el.innerHTML = '<p class="hint">Riwayat tidak bisa dibuka (penyimpanan browser dimatikan / mode pribadi).</p>'; return; }
  if (!list.length) { el.innerHTML = '<p class="hint">Belum ada riwayat.</p>'; return; }
  el.innerHTML = list.map(r => `<div class="rw-item" data-id="${r.id}"><div><b>${esc(rwNama(r))}</b> <span class="rw-b ${r.cdn ? 'c' : 'b'}">${r.cdn ? 'DropToCDN' : 'Browser'}</span><br><small>${esc(new Date(r.waktu).toLocaleString('id-ID'))} · ${rwMB(r.size)}${r.info ? ' · ' + esc(r.info) : ''}</small></div>
    <div class="rw-act"><button type="button" class="mini" data-a="dl">⬇ Unduh</button>${r.cdn ? '<button type="button" class="mini" data-a="cp">Salin link</button>' : (r.size <= RW_CDN_MAX ? '<button type="button" class="mini" data-a="up">Upload ke DropToCDN</button>' : '')}<button type="button" class="mini danger" data-a="del">Hapus</button></div></div>`).join('') +
    '<p class="hint">Riwayat tersimpan di browser ini. Yang bertanda "Browser" hilang kalau data / cache situs dihapus (atau upload ke DropToCDN kalau ≤ 5 MB). Menghapus entri DropToCDN hanya menghapus dari riwayat, file di DropToCDN tetap ada.</p>';
  el.onclick = async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const id = +b.closest('.rw-item').dataset.id;
    try {
      const r = await rwGet(id); if (!r) return;
      if (b.dataset.a === 'dl') await rwUnduh(r);
      else if (b.dataset.a === 'up') { b.disabled = true; b.textContent = 'Mengunggah…'; try { await rwKeCdn(id); } catch (e4) { kabar('Gagal: ' + (e4 && (e4.userMsg || e4.message) || e4)); } rwRender(el, tipe); }
      else if (b.dataset.a === 'cp') { try { await navigator.clipboard.writeText(r.cdn); b.textContent = 'Tersalin ✓'; } catch (e2) { prompt('Salin link:', r.cdn); } }
      else if (b.dataset.a === 'del') { if ((await konfirm('Hapus dari riwayat?'))) { await rwDel(id); rwRender(el, tipe); } }
    } catch (e3) { kabar('Gagal: ' + (e3 && e3.message || e3)); }
  };
}
