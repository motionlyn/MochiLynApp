/* FOTO PRODUK APLIKASI PREMIUM (v41): berdiri sendiri, TERPISAH dari foto Harga Barang (gambar.js).
   Foto dipotong persegi dari tengah, dikecilkan (256 px, turun otomatis kalau perlu) dan dikompres <= 30 KB, lalu disimpan langsung di kolom
   premium_produk.logo sebagai data. Tidak memakai Supabase Storage, jadi tidak butuh bucket / gambar-setup.sql.
   Memakai: dlg, esc, $, api, isOwner, prem, reloadPrem (app.js). */
'use strict';

const PF_MAX_KB = 30;
async function pfBaca(file) {
  try { return await createImageBitmap(file); }
  catch (e) {
    return await new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('Foto tidak bisa dibaca.')); }; i.src = u; });
  }
}
async function pfKompres(file) {
  const src = await pfBaca(file), W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
  const sisi = Math.min(W, H), sx = (W - sisi) / 2, sy = (H - sisi) / 2;
  let webp = false; try { webp = document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'); } catch (e) { /* jpeg */ }
  const type = webp ? 'image/webp' : 'image/jpeg';
  let ukuran = Math.min(256, sisi);
  for (let t = 0; t < 8; t++) {
    const c = document.createElement('canvas'); c.width = c.height = Math.max(24, Math.round(ukuran));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, sx, sy, sisi, sisi, 0, 0, c.width, c.height);
    for (const q of [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]) {
      const b = await new Promise(ok => c.toBlob(ok, type, q));
      if (b && b.size <= PF_MAX_KB * 1024) return b;
    }
    ukuran *= 0.8;
  }
  throw new Error('Foto tidak bisa dikecilkan sampai ' + PF_MAX_KB + ' KB.');
}
const pfData = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(new Error('Foto tidak bisa dibaca.')); f.readAsDataURL(blob); });

function produkDialog(p) {
  if (!isOwner()) return;
  const st = { logo: p ? p.logo || null : null, ganti: false, sibuk: false };
  const d = dlg('prodDlg', `<form id="prodF"><h2>${p ? 'Ubah produk' : 'Tambah produk'}</h2>
    ${p ? '' : '<label class="fld">Kode (untuk alamat, huruf kecil/angka/-)<input id="prodK" maxlength="30" required placeholder="mis. capcut"></label>'}
    <label class="fld">Nama produk<input id="prodN" maxlength="60" required value="${esc(p ? p.nama : '')}"></label>
    <label class="fld">Foto produk (dipotong persegi, otomatis dikecilkan)<input type="file" id="pfF" accept="image/*"></label>
    <div class="ig-prev"><img id="pfImg" alt="Pratinjau foto" hidden></div>
    <div class="row ig-row"><button type="button" class="mini danger" id="pfDel" hidden>Hapus foto</button></div>
    <p class="hint" id="pfInfo"></p><p class="err" id="prodE" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="prodX">Batal</button><button class="btn" id="prodOk">Simpan</button></div></form>`, 'pay');
  const gambar = () => { const im = $('#pfImg'); im.hidden = !st.logo; if (st.logo) im.src = st.logo; $('#pfDel').hidden = !st.logo; };
  gambar();
  $('#prodX').onclick = () => d.close();
  $('#pfDel').onclick = () => { st.logo = null; st.ganti = true; $('#pfF').value = ''; $('#pfInfo').textContent = ''; gambar(); };
  $('#pfF').onchange = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    st.sibuk = true; $('#prodOk').disabled = true; $('#prodE').textContent = ''; $('#pfInfo').textContent = 'Memproses foto…';
    try { const b = await pfKompres(f); st.logo = await pfData(b); st.ganti = true; $('#pfInfo').textContent = `Siap: ${Math.round(b.size / 1024 * 10) / 10} KB.`; gambar(); }
    catch (err) { $('#pfInfo').textContent = ''; $('#prodE').textContent = err.message || 'Foto gagal diproses.'; }
    finally { st.sibuk = false; $('#prodOk').disabled = false; }
  };
  $('#prodF').onsubmit = async e => {
    e.preventDefault(); if (st.sibuk) return;
    const nama = $('#prodN').value.trim(); if (!nama) return; $('#prodE').textContent = '';
    try {
      if (p) await api(`/rest/v1/premium_produk?id=eq.${p.id}`, { method: 'PATCH', body: Object.assign({ nama }, st.ganti ? { logo: st.logo } : {}) });
      else {
        const kode = $('#prodK').value.trim().toLowerCase();
        if (!/^[a-z0-9-]{1,30}$/.test(kode)) { $('#prodE').textContent = 'Kode hanya huruf kecil, angka, dan tanda -.'; return; }
        await api('/rest/v1/premium_produk', { method: 'POST', body: { kode, nama, logo: st.logo, urutan: (prem.length || 0) + 1, aktif: true } });
      }
      d.close(); reloadPrem();
    } catch (err) {
      let m = String(err && err.message || err); try { const j = JSON.parse(m); m = j.message || j.hint || j.error || m; } catch (e2) { /* bukan JSON */ }
      $('#prodE').textContent = 'Gagal menyimpan: ' + m.slice(0, 160) + (/duplicate|unique/i.test(m) ? ' (kode sudah dipakai)' : /row-level|permission|jwt|401|403/i.test(m) ? ' (login owner lagi)' : '');
    }
  };
}
