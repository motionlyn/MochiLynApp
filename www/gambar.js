/* GAMBAR (v36): pilih foto -> potong sesuai rasio -> kompres 50-250 KB -> unggah ke Supabase Storage (bucket "gambar"; logo produk Premium disimpan langsung di database). Khusus Owner.
   Plus dialog Owner: tambah / ubah kategori, tambah sub kategori (Harga Barang), tambah / ubah produk (Aplikasi Premium).
   Butuh gambar-setup.sql. Memakai: dlg, closeDlg, esc, $, cfg, api, getToken, isOwner, loadDb, route, cats, reloadPrem, editing (app.js). */
'use strict';

const IMG_KEY = 'mlc:imgpref';
const IMG_SIZES = [10, 20, 30, 50, 75, 100, 150, 200];
const IMG_RATIOS = [['9:16', 9, 16], ['16:9', 16, 9], ['1:1', 1, 1], ['4:5', 4, 5], ['custom', 0, 0]];
const imgWebp = () => { try { return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'); } catch (e) { return false; } };
async function imgLoad(file) {
  try { return await createImageBitmap(file); }
  catch (e) { return await new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('Gambar tidak bisa dibaca.')); }; i.src = u; }); }
}
// potong tengah sesuai rasio rw:rh, lalu cari kualitas tertinggi yang masih <= maks KB (kalau perlu, resolusi diturunkan)
async function imgCompress(file, o) {
  const src = await imgLoad(file), W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
  const r = o.rw / o.rh; let cw, ch;
  if (W / H > r) { ch = H; cw = H * r; } else { cw = W; ch = W / r; }
  const sx = (W - cw) / 2, sy = (H - ch) / 2, type = imgWebp() ? 'image/webp' : 'image/jpeg', max = o.maxKB * 1024, min = o.minKB * 1024;
  let s = Math.min(1, 1080 / Math.max(cw, ch));
  for (let t = 0; t < 14; t++) {
    const w = Math.max(16, Math.round(cw * s)), h = Math.max(16, Math.round(ch * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(src, sx, sy, cw, ch, 0, 0, w, h);
    const enc = q => new Promise(ok => c.toBlob(b => ok(b), type, q));
    const note = b => b.size < min ? `Di bawah minimal ${o.minKB} KB (gambar sederhana / resolusi sumber kecil).` : '';
    const hi = await enc(0.95);
    if (hi && hi.size <= max) return { blob: hi, w, h, note: note(hi) };
    let best = await enc(0.35);
    if (!best || best.size > max) { s *= 0.85; continue; }
    let a = 0.35, b = 0.95;
    for (let i = 0; i < 7; i++) { const m = (a + b) / 2, mb = await enc(m); if (mb && mb.size <= max) { best = mb; a = m; } else b = m; }
    return { blob: best, w, h, note: note(best) };
  }
  throw new Error('Tidak bisa dikompres sekecil itu. Naikkan ukuran maksimal.');
}
async function imgUpload(blob, folder) {
  const tok = await getToken(); if (!tok) throw new Error('Login owner lagi.');
  const path = `${folder}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${blob.type.includes('webp') ? 'webp' : 'jpg'}`;
  const r = await fetch(`${cfg.SUPABASE_URL}/storage/v1/object/gambar/${path}`, { method: 'POST', headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': blob.type, 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' }, body: blob });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(r.status === 404 || /bucket/i.test(t) ? 'Bucket "gambar" belum ada: jalankan gambar-setup.sql.' : (t.slice(0, 140) || 'Gagal mengunggah (' + r.status + ')')); }
  return `${cfg.SUPABASE_URL}/storage/v1/object/public/gambar/${path}`;
}
function imgDataUrl(blob) {
  return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = () => no(new Error('Foto tidak bisa dibaca.')); f.readAsDataURL(blob); });
}
async function imgHapus(url) {
  try {
    const m = String(url || '').match(/\/object\/public\/gambar\/(.+)$/); if (!m) return;
    const tok = await getToken(); if (!tok) return;
    await fetch(`${cfg.SUPABASE_URL}/storage/v1/object/gambar/${m[1]}`, { method: 'DELETE', headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok } });
  } catch (e) { /* file yatim tidak masalah */ }
}

/* dialog pilih foto: mengembalikan alamat gambar (sudah diunggah) atau null kalau dibatalkan */
function pilihGambar({ folder = 'umum', judul = 'Foto', lokal = false } = {}) {
  return new Promise(resolve => {
    if (!isOwner()) { kabar('Khusus owner.'); return resolve(null); }
    // lokal = foto kecil (logo produk Premium) disimpan langsung sebagai data di database, TANPA Supabase Storage (maks 50 KB)
    const SZ = lokal ? IMG_SIZES.filter(n => n <= 50) : IMG_SIZES, KEY = lokal ? IMG_KEY + '-lokal' : IMG_KEY;
    let pref = { rasio: '1:1', cw: 3, ch: 2, min: 10, max: lokal ? 30 : 100 };
    try { pref = Object.assign(pref, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* default */ }
    const near = v => SZ.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a, SZ[0]);   // pilihan lama (mis. 250) disesuaikan ke pilihan yang ada
    pref.min = near(+pref.min || 10); pref.max = near(+pref.max || 100); if (pref.min > pref.max) pref.min = pref.max;
    const opt = v => SZ.map(n => `<option value="${n}"${n === v ? ' selected' : ''}>${n}</option>`).join('');
    const d = dlg('imgDlg', `<h2>${esc(judul)}</h2>
      <label class="fld">Pilih foto<input type="file" id="igF" accept="image/*"></label>
      <p class="hint">Rasio (gambar dipotong dari tengah):</p>
      <div class="ig-ratio" id="igR">${IMG_RATIOS.map(([k]) => `<button type="button" class="mini${pref.rasio === k ? ' on' : ''}" data-r="${k}">${k === 'custom' ? 'Custom' : k}</button>`).join('')}</div>
      <div class="g-row" id="igC" ${pref.rasio === 'custom' ? '' : 'hidden'}><label class="chk">Lebar <input id="igCw" type="number" min="1" max="100" value="${pref.cw}" style="width:4.5rem"></label><b>:</b><label class="chk">Tinggi <input id="igCh" type="number" min="1" max="100" value="${pref.ch}" style="width:4.5rem"></label></div>
      <div class="g-row"><label class="chk">Min <select id="igMin">${opt(pref.min)}</select> KB</label><label class="chk">Maks <select id="igMax">${opt(pref.max)}</select> KB</label></div>
      <div class="ig-prev"><img id="igImg" alt="Pratinjau" hidden></div>
      <p class="hint" id="igInfo">Pilih foto dulu.</p><p class="err" id="igErr" role="alert"></p>
      <div class="row"><button type="button" class="btn ghost" id="igX">Batal</button><button type="button" class="btn" id="igOk" disabled>Pakai foto ini</button></div>`, 'pay');
    let done = false, res = null, tm = 0, seq = 0;
    const fin = v => { if (done) return; done = true; resolve(v); };
    d.onDlgClose = () => fin(null);
    $('#igX').onclick = () => d.close();
    const state = () => {
      const r = pref.rasio, cust = r === 'custom';
      const rr = cust ? [Math.max(1, +$('#igCw').value || 1), Math.max(1, +$('#igCh').value || 1)] : IMG_RATIOS.find(x => x[0] === r).slice(1);
      return { rw: rr[0], rh: rr[1], minKB: +$('#igMin').value, maxKB: +$('#igMax').value };
    };
    const run = () => {
      clearTimeout(tm);
      const f = $('#igF').files[0]; if (!f) return;
      tm = setTimeout(async () => {
        const my = ++seq, o = state(); $('#igOk').disabled = true; $('#igErr').textContent = ''; $('#igInfo').textContent = 'Memproses…';
        try {
          const c = await imgCompress(f, o); if (my !== seq) return;
          res = c; const im = $('#igImg'); im.hidden = false; im.src = URL.createObjectURL(c.blob);
          $('#igInfo').textContent = `${Math.round(c.blob.size / 1024)} KB · ${c.w}×${c.h} · ${c.blob.type.split('/')[1]}${c.note ? ' · ' + c.note : ''}`; $('#igOk').disabled = false;
        } catch (e) { if (my === seq) { res = null; $('#igInfo').textContent = ''; $('#igErr').textContent = e.message; } }
      }, 150);
    };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ rasio: pref.rasio, cw: +$('#igCw').value || 3, ch: +$('#igCh').value || 2, min: +$('#igMin').value, max: +$('#igMax').value })); } catch (e) { /* abaikan */ } };
    $('#igF').onchange = run;
    $('#igR').onclick = e => { const b = e.target.closest('button[data-r]'); if (!b) return; pref.rasio = b.dataset.r; document.querySelectorAll('#igR button').forEach(x => x.classList.toggle('on', x === b)); $('#igC').hidden = pref.rasio !== 'custom'; save(); run(); };
    $('#igCw').oninput = $('#igCh').oninput = () => { save(); run(); };
    $('#igMin').onchange = () => { if (+$('#igMin').value > +$('#igMax').value) $('#igMax').value = $('#igMin').value; save(); run(); };
    $('#igMax').onchange = () => { if (+$('#igMax').value < +$('#igMin').value) $('#igMin').value = $('#igMax').value; save(); run(); };
    $('#igOk').onclick = async () => {
      if (!res) return; $('#igOk').disabled = true; $('#igInfo').textContent = 'Mengunggah…';
      try { let url; if (lokal) url = await imgDataUrl(res.blob); else { try { url = await imgUpload(res.blob, folder); } catch (e1) { url = await imgDataUrl(res.blob); } }   // Storage gagal -> simpan langsung sebagai data
        fin(url); d.close(); }
      catch (e) { $('#igErr').textContent = e.message; $('#igInfo').textContent = ''; $('#igOk').disabled = false; }
    };
  });
}

/* ---------- foto di dialog "Tambah / ubah barang" ---------- */
function imgFieldDraw() {
  const im = $('#enImg'), img = editing && editing.image;
  im.hidden = !img; if (img) im.src = img; $('#enDel').hidden = !img;
}
$('#enPick').onclick = async () => {
  const u = await pilihGambar({ folder: 'barang', judul: 'Foto barang' }); if (!u) return;
  if (editing.image && editing.image !== (editing.item && editing.item.image)) imgHapus(editing.image);   // foto sementara sebelumnya
  editing.image = u; imgFieldDraw();
};
$('#enDel').onclick = () => { if (editing.image && editing.image !== (editing.item && editing.item.image)) imgHapus(editing.image); editing.image = null; imgFieldDraw(); };
$('#editDlg').addEventListener('close', () => { if (editing && !editing.saved && editing.image && editing.image !== (editing.item && editing.item.image)) imgHapus(editing.image); });

/* ---------- dialog Owner: kategori, sub kategori ---------- */
function fotoField(state, folder, judul, lokal) {
  const html = `<div class="img-field"><img id="kfImg" class="item-img" alt="" hidden><div class="row ig-row"><button type="button" class="mini" id="kfPick">📷 Foto</button><button type="button" class="mini danger" id="kfDel" hidden>Hapus foto</button></div></div>`;
  const draw = () => { const im = $('#kfImg'); im.hidden = !state.img; if (state.img) im.src = state.img; $('#kfDel').hidden = !state.img; };
  const bind = () => {
    draw();
    $('#kfPick').onclick = async () => { const u = await pilihGambar({ folder, judul, lokal: !!lokal }); if (!u) return; if (state.img && state.img !== state.orig) imgHapus(state.img); state.img = u; draw(); };
    $('#kfDel').onclick = () => { if (state.img && state.img !== state.orig) imgHapus(state.img); state.img = null; draw(); };
  };
  return { html, bind };
}
function katDialog(c) {
  if (!isOwner()) return;
  const st = { img: c ? c.image || null : null, orig: c ? c.image || null : null, saved: false };
  const f = fotoField(st, 'kategori', 'Foto kategori');
  const d = dlg('katDlg', `<form id="katF"><h2>${c ? 'Ubah kategori' : 'Tambah kategori'}</h2>
    <label class="fld">Nama kategori<input id="katN" maxlength="60" required value="${esc(c ? c.name : '')}"></label>
    ${c ? '' : '<label class="fld">Sub kategori awal (pisahkan dengan koma)<input id="katS" maxlength="200" value="Semua" placeholder="mis. Filter, Kretek"></label>'}
    ${f.html}<p class="err" id="katE" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="katX">Batal</button>${c ? '<button type="button" class="btn danger" id="katDel">Hapus</button>' : ''}<button class="btn">Simpan</button></div></form>`, 'pay');
  f.bind(); d.onDlgClose = () => { if (!st.saved && st.img && st.img !== st.orig) imgHapus(st.img); };
  $('#katX').onclick = () => d.close();
  const del = $('#katDel');
  if (del) del.onclick = async () => {
    if (!(await konfirm(`Hapus kategori "${c.name}" beserta semua sub kategori dan barangnya? Tidak bisa dibatalkan.`))) return;
    try {
      const urls = [c.image, ...c.subs.flatMap(s => s.items.map(i => i.image))].filter(Boolean);
      await api(`/rest/v1/kategori?id=eq.${c.id}`, { method: 'DELETE' }); urls.forEach(imgHapus);
      st.saved = true; d.close(); await loadDb(); location.hash = '#harga'; route();
    } catch (e) { $('#katE').textContent = 'Gagal menghapus: ' + String(e.message || e).slice(0, 140); }
  };
  $('#katF').onsubmit = async e => {
    e.preventDefault(); const nama = $('#katN').value.trim(); if (!nama) return; $('#katE').textContent = '';
    try {
      if (c) {
        await api(`/rest/v1/kategori?id=eq.${c.id}`, { method: 'PATCH', body: Object.assign({ nama }, st.img || st.orig ? { gambar: st.img } : {}) });
        if (st.orig && st.orig !== st.img) imgHapus(st.orig);
      } else {
        const urutan = Math.max(0, ...cats.map(x => x.order || 0)) + 1;
        const r = await api('/rest/v1/kategori', { method: 'POST', body: Object.assign({ nama, urutan }, st.img ? { gambar: st.img } : {}), headers: { Prefer: 'return=representation' } });
        const id = r && r[0] && r[0].id; if (!id) throw new Error('id');
        const subs = ($('#katS').value || 'Semua').split(',').map(x => x.trim()).filter(Boolean).slice(0, 12);
        await api('/rest/v1/sub_kategori', { method: 'POST', body: (subs.length ? subs : ['Semua']).map((n, i) => ({ kategori_id: id, nama: n, urutan: i + 1 })) });
      }
      st.saved = true; d.close(); await loadDb(); route();
    } catch (err) { $('#katE').textContent = 'Gagal menyimpan: ' + String(err.message || err).slice(0, 140) + ' (jalankan gambar-setup.sql kalau pesannya soal kolom gambar)'; }
  };
}
function subDialog(ci, si) {
  const c = cats[ci]; if (!c || !isOwner()) return;
  const sub = si === undefined || si === null ? null : c.subs[si];
  const st = { img: sub ? sub.image || null : null, orig: sub ? sub.image || null : null, saved: false };
  const f = fotoField(st, 'sub', 'Foto sub kategori');
  const d = dlg('subDlg', `<form id="subF"><h2>${sub ? 'Ubah sub kategori' : 'Tambah sub kategori'}</h2><p class="hint">Di kategori ${esc(c.name)}</p>
    <label class="fld">Nama sub kategori<input id="subN" maxlength="60" required value="${esc(sub ? sub.name : '')}"></label>
    ${f.html}<p class="err" id="subE" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="subX">Batal</button>${sub && c.subs.length > 1 ? '<button type="button" class="btn danger" id="subDel">Hapus</button>' : ''}<button class="btn">Simpan</button></div></form>`, 'pay');
  f.bind(); d.onDlgClose = () => { if (!st.saved && st.img && st.img !== st.orig) imgHapus(st.img); };
  $('#subX').onclick = () => d.close();
  const del = $('#subDel');
  if (del) del.onclick = async () => {
    if (!(await konfirm(`Hapus sub kategori "${sub.name}" beserta semua barangnya? Tidak bisa dibatalkan.`))) return;
    try {
      const urls = [sub.image, ...sub.items.map(i => i.image)].filter(Boolean);
      await api(`/rest/v1/sub_kategori?id=eq.${sub.id}`, { method: 'DELETE' }); urls.forEach(imgHapus);
      st.saved = true; d.close(); await loadDb(); location.hash = `#k${ci}`; route();
    } catch (err) { $('#subE').textContent = 'Gagal menghapus: ' + String(err.message || err).slice(0, 140); }
  };
  $('#subF').onsubmit = async e => {
    e.preventDefault(); const nama = $('#subN').value.trim(); if (!nama) return; $('#subE').textContent = '';
    try {
      if (sub) {
        await api(`/rest/v1/sub_kategori?id=eq.${sub.id}`, { method: 'PATCH', body: Object.assign({ nama }, st.img || st.orig ? { gambar: st.img } : {}) });
        if (st.orig && st.orig !== st.img) imgHapus(st.orig);
      } else {
        await api('/rest/v1/sub_kategori', { method: 'POST', body: Object.assign({ kategori_id: c.id, nama, urutan: c.subs.length + 1 }, st.img ? { gambar: st.img } : {}) });
      }
      st.saved = true; d.close(); await loadDb(); location.hash = `#k${ci}-s${sub ? si : c.subs.length}`; route();
    } catch (err) { $('#subE').textContent = 'Gagal menyimpan: ' + String(err.message || err).slice(0, 140) + ' (jalankan gambar-setup.sql kalau pesannya soal kolom gambar)'; }
  };
}

/* Foto produk Aplikasi Premium ada di premium-foto.js (terpisah dari Harga Barang). */
