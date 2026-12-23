/* STIKER 7 HARI + PERMANEN (v18). Butuh chat-v3-setup.sql. Memakai fungsi dari app.js: rpc, chat, tokenNow, isOwner, dlg, closeDlg, sendChat, readDataUrl, esc, $, api, myRank. */
'use strict';

Object.assign(CHAT_ERR, {
  tidak_boleh: 'Kamu tidak punya izin untuk ini.', tidak_boleh_target: 'Kamu hanya bisa mengatur orang dengan role di bawahmu.',
  role_terlalu_tinggi: 'Role yang diberikan harus di bawah role-mu.', tidak_bisa_diri_sendiri: 'Tidak bisa mengatur akun sendiri.',
  role_tidak_valid: 'Role tidak valid.', user_tidak_ada: 'Akun tidak ditemukan.',
  kunci_kosong: 'Upload stiker 7 hari belum diaktifkan: owner belum mengisi API key (tombol ⚙ di panel stiker).',
  bukan_gambar: 'File harus gambar PNG, JPG, WebP, atau GIF.', file_kosong: 'Pilih gambar dulu.',
  url_tidak_diizinkan: 'Alamat gambar dari droptocdn tidak dikenali. Owner bisa menyesuaikan di ⚙ pengaturan stiker.',
  url_tidak_valid: 'Alamat gambar tidak valid.', batas_stiker: 'Batas stiker tercapai (maks 20 stiker 7 hari aktif / 30 stiker permanen per akun). Hapus yang lama dulu.',
  bukan_pro: 'Stiker permanen khusus role Pro ke atas.', gambar_terlalu_besar: 'Gambar terlalu besar. Pilih resolusi ½ atau ¼.',
  gambar_tidak_valid: 'Gambar tidak valid.', reso_tidak_valid: 'Resolusi tidak valid.',
  stiker_kedaluwarsa: 'Stiker ini sudah kedaluwarsa.', stiker_tidak_ada: 'Stiker ini sudah dihapus.', stiker_tidak_valid: 'Stiker tidak valid.'
});

const STK = { tab: 'bawaan', data: null, cache: new Map(), busy: new Set(), loading: false, panel: null };
const STK_API = 'https://api.droptocdn.com/v1/files';
const STK_MAX_PERM = 2900000;          // karakter data URL (batas server 3.000.000)
const STK_PX = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/* ---------- panel stiker: tab Bawaan | 7 hari | Permanen ---------- */
function stkTabs() {
  const T = [['bawaan', 'Bawaan'], ['t', '7 hari'], ['p', 'Permanen']];
  return `<div class="stk-tabs">${T.map(([k, n]) => `<button type="button" data-tab="${k}" class="${STK.tab === k ? 'on' : ''}">${n}</button>`).join('')}<button type="button" data-tab="add" class="stk-add">+ Tambah</button>${isOwner() ? '<button type="button" data-tab="cfg" aria-label="Pengaturan stiker">⚙</button>' : ''}</div>`;
}
function stkGrid() {
  if (STK.tab === 'bawaan') return STIKER.map((c, i) => `<button type="button" data-s="${c}" aria-label="Stiker ${i + 1}"><img src="img/stiker/${c}.jpg" alt="Stiker ${i + 1}" loading="lazy"></button>`).join('');
  if (!STK.data) return `<p class="note stk-note">${STK.loading ? 'Memuat…' : 'Gagal memuat. Pastikan chat-v3-setup.sql sudah dijalankan.'}</p>`;
  if (STK.tab === 't') {
    const a = STK.data.sementara || [];
    return a.length ? a.map(x => `<div class="stk-it"><button type="button" data-s="${esc(x.kode)}" aria-label="Stiker 7 hari"><img src="${esc(x.url)}" alt="Stiker" loading="lazy" onerror="this.closest('.stk-it').remove()"></button><small>${x.sisa_jam >= 24 ? Math.ceil(x.sisa_jam / 24) + ' hr' : x.sisa_jam + ' jam'}</small>${x.hapus ? `<button type="button" class="stk-x" data-del="${esc(x.kode)}" aria-label="Hapus stiker">×</button>` : ''}</div>`).join('') : '<p class="note stk-note">Belum ada stiker 7 hari. Tekan “+ Tambah”.</p>';
  }
  const a = STK.data.tetap || [];
  return a.length ? a.map(x => `<div class="stk-it"><button type="button" data-s="${esc(x.kode)}" aria-label="Stiker permanen"><img src="${esc(x.thumb)}" alt="Stiker" loading="lazy"></button><small>${esc(x.reso === 'full' ? 'full' : x.reso)}</small>${x.hapus ? `<button type="button" class="stk-x" data-del="${esc(x.kode)}" aria-label="Hapus stiker">×</button>` : ''}</div>`).join('') : '<p class="note stk-note">Belum ada stiker permanen. Role Pro ke atas bisa menambah lewat “+ Tambah”.</p>';
}
function stkDraw() { const p = STK.panel; if (!p) return; p.innerHTML = stkTabs() + `<div class="stk-grid">${stkGrid()}</div>`; }
async function stkLoad() {
  STK.loading = true; if (STK.tab !== 'bawaan') stkDraw();
  try {
    const r = await rpc('stiker_daftar', { p_token: tokenNow() });
    STK.data = r && !r.error ? r : null;
    if (r && r.error === 'sesi_habis' && !isOwner()) { saveChat(null); }
  } catch (e) { STK.data = null; }
  STK.loading = false; stkDraw();
}

/* Pasang panel stiker ke tombol + kotak (dipakai Chat Global dan Chat Pribadi / Grup). onPick(kode) dipanggil saat stiker dipilih. */
function stkAttach(panel, btn, onPick, onOpen) {
  btn.onclick = () => {
    panel.hidden = !panel.hidden; if (onOpen) onOpen(panel);
    if (!panel.hidden) { STK.panel = panel; stkDraw(); stkLoad(); }
  };
  panel.onclick = async e => {
    STK.panel = panel;
    const tb = e.target.closest('button[data-tab]');
    if (tb) {
      const t = tb.dataset.tab;
      if (t === 'add') return stkAddOpen();
      if (t === 'cfg') return stkCfgOpen();
      STK.tab = t; stkDraw(); if (t !== 'bawaan') stkLoad(); return;
    }
    const dx = e.target.closest('button[data-del]');
    if (dx) {
      if (!(await konfirm('Hapus stiker ini untuk semua orang?'))) return;
      try {
        const r = await rpc('stiker_hapus', { p_token: tokenNow(), p_kode: dx.dataset.del });
        if (r.error) throw new Error(r.error);
        STK.cache.delete(dx.dataset.del); stkLoad();
      } catch (x) { kabar(CHAT_ERR[String(x.message)] || 'Gagal menghapus stiker.'); }
      return;
    }
    const b = e.target.closest('button[data-s]'); if (!b) return;
    panel.hidden = true;
    await onPick(b.dataset.s);
  };
}
stkAttach($('#stkPanel'), $('#stkBtn'), code => sendChat('', code), () => { $('#sugg').hidden = true; });

/* ---------- tampilkan stiker 7 hari / permanen di pesan ---------- */
async function stkHydrate() {
  const imgs = [...document.querySelectorAll('img[data-sk]')].filter(i => i.dataset.sk && !i.dataset.done);
  if (!imgs.length) return;
  const need = [...new Set(imgs.map(i => i.dataset.sk))].filter(k => !STK.cache.has(k) && !STK.busy.has(k));
  for (let n = 0; n < need.length; n += 12) {
    const part = need.slice(n, n + 12); part.forEach(k => STK.busy.add(k));
    try {
      const r = await rpc('stiker_ambil', { p_token: tokenNow(), p_kodes: part });
      const m = (r && r.stiker) || {};
      part.forEach(k => STK.cache.set(k, m[k] || null));
    } catch (e) { /* coba lagi pada pesan berikutnya */ }
    part.forEach(k => STK.busy.delete(k));
  }
  document.querySelectorAll('img[data-sk]').forEach(i => {
    if (i.dataset.done || !STK.cache.has(i.dataset.sk)) return;
    const v = STK.cache.get(i.dataset.sk); i.dataset.done = '1';
    if (v) { i.src = v; i.classList.remove('stk-lazy'); i.onerror = () => i.replaceWith(document.createTextNode('[stiker tidak bisa dimuat]')); }
    else i.replaceWith(Object.assign(document.createElement('em'), { className: 'stk-gone', textContent: '[stiker kedaluwarsa / dihapus]' }));
  });
}

/* ---------- tambah stiker ---------- */
function stkLoadImg(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), i = new Image();
    i.onload = () => { URL.revokeObjectURL(u); ok(i); };
    i.onerror = () => { URL.revokeObjectURL(u); no(new Error('baca')); };
    i.src = u;
  });
}
function stkCanvas(img, w, h) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height); return c;
}
const stkFit = (img, max) => { const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); return [img.naturalWidth * s, img.naturalHeight * s]; };
const stkBlob = (c, type, q) => new Promise(ok => c.toBlob(b => ok(b), type, q));

function pickUrl(j, depth = 0) {
  if (!j || depth > 4) return null;
  if (typeof j === 'string') return /^https:\/\/\S+$/.test(j) ? j : null;
  if (typeof j !== 'object') return null;
  for (const k of ['cdn_url', 'cdnUrl', 'url', 'public_url', 'publicUrl', 'link', 'file_url', 'download_url', 'href']) { const u = pickUrl(j[k], depth + 1); if (u) return u; }
  for (const k of Object.keys(j)) { const u = pickUrl(j[k], depth + 1); if (u) return u; }
  return null;
}

function stkAddOpen() {
  if (!chat && !isOwner()) return needLoginStk();
  const canPerm = isOwner() || myRank() >= 1;
  const d = dlg('stkAddDlg', `<form id="skForm"><h2>Tambah stiker</h2>
    <label class="fld">Gambar<input type="file" id="skFile" accept="image/png,image/jpeg,image/webp,image/gif" required></label>
    <img id="skPrev" class="sk-prev" alt="" hidden>
    <fieldset class="sk-mode"><legend>Jenis</legend>
      <label class="chk"><input type="radio" name="skJenis" value="t" checked> 7 hari (trial, semua role)</label>
      <label class="chk"><input type="radio" name="skJenis" value="p" ${canPerm ? '' : 'disabled'}> Permanen${canPerm ? '' : ' (khusus Pro ke atas)'}</label>
    </fieldset>
    <label class="fld" id="skResoW" hidden>Resolusi<select id="skReso"><option value="full">Full (ukuran asli)</option><option value="1/2">½ resolusi</option><option value="1/4">¼ resolusi</option></select></label>
    <p class="hint" id="skInfo">Pilih gambar dulu.</p><p class="err" id="skErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="skX">Batal</button><button class="btn" id="skGo">Tambah</button></div></form>`);
  let img = null;
  const jenis = () => d.querySelector('input[name="skJenis"]:checked').value;
  const info = () => {
    $('#skResoW').hidden = jenis() !== 'p';
    const e = $('#skInfo');
    if (!img) { e.textContent = 'Pilih gambar dulu.'; return; }
    const w = img.naturalWidth, h = img.naturalHeight;
    if (jenis() === 't') { e.textContent = `Ukuran ${w}×${h}. Diunggah ke droptocdn dan aktif 7 hari. Gambar besar dikecilkan otomatis.`; return; }
    const f = { full: 1, '1/2': .5, '1/4': .25 }[$('#skReso').value];
    e.textContent = `Ukuran asli ${w}×${h}${f < 1 ? ` → ${Math.round(w * f)}×${Math.round(h * f)} (GIF jadi gambar diam)` : ' (disimpan apa adanya)'}. Disimpan permanen di database.`;
  };
  $('#skX').onclick = () => d.close();
  d.querySelectorAll('input[name="skJenis"]').forEach(r => { r.onchange = info; });
  $('#skReso').onchange = info;
  $('#skFile').onchange = async () => {
    const f = $('#skFile').files[0]; img = null; $('#skErr').textContent = ''; $('#skPrev').hidden = true;
    if (!f) return info();
    try { img = await stkLoadImg(f); $('#skPrev').src = img.src; $('#skPrev').hidden = false; } catch (e) { $('#skErr').textContent = 'Gambar tidak bisa dibaca.'; }
    info();
  };
  $('#skForm').onsubmit = async e => {
    e.preventDefault();
    const f = $('#skFile').files[0], err = m => { $('#skErr').textContent = m; $('#skGo').disabled = false; };
    if (!f || !img) return err('Pilih gambar dulu.');
    if (f.size > 12 * 1024 * 1024) return err('File terlalu besar (maks 12 MB).');
    $('#skErr').textContent = ''; $('#skGo').disabled = true; $('#skGo').textContent = 'Memproses…';
    try {
      const r = jenis() === 't' ? await stkAddTemp(f, img) : await stkAddPerm(f, img, $('#skReso').value);
      if (r.error) return err(CHAT_ERR[r.error] || r.msg || 'Gagal. Coba lagi.');
      d.close(); STK.tab = jenis(); STK.data = null; if (STK.panel) STK.panel.hidden = false; stkDraw(); stkLoad();
    } catch (x) { err(x && x.userMsg ? x.userMsg : 'Gagal menambah stiker. Coba lagi.'); }
    finally { const g = $('#skGo'); if (g) g.textContent = 'Tambah'; }
  };
  info();
}
function needLoginStk() { if (typeof needLogin === 'function') needLogin('Masuk atau daftar dulu untuk menambah stiker.'); }

/* Jalur 1 (utama): lewat Edge Function stiker-upload di Supabase (tanpa masalah CORS, API key tetap di server).
   Jalur 2 (cadangan): langsung dari browser ke droptocdn (hanya jalan kalau droptocdn mengizinkan CORS). */
const STK_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/stiker-upload';
async function stkUploadEdge(blob, nama) {
  const fd = new FormData(); fd.append('file', blob, nama); fd.append('token', tokenNow() || '');
  const h = { apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut tanpa */ } }
  let res;
  try { res = await fetch(STK_EDGE, { method: 'POST', headers: h, body: fd }); } catch (e) { return { off: 'jaringan' }; }
  if (res.status === 404) return { off: 'belum_dipasang' };
  if (res.status === 401 || res.status === 403) return { off: 'jwt' };
  const j = await res.json().catch(() => null);
  if (!j) return { off: 'balasan_aneh' };
  if (j.error) {
    if (j.error === 'server_gagal' || j.error === 'database_gagal') { const x = new Error('edge'); x.userMsg = 'Fungsi stiker-upload bermasalah: ' + (j.detail || j.error); throw x; }
    if (j.error === 'file_terlalu_besar') { const x = new Error('besar'); x.userMsg = 'File terlalu besar untuk diunggah (maks 3 MB).'; throw x; }
    return { error: j.error };
  }
  return { status: j.status, txt: j.raw || '' };
}
async function stkUploadDirect(blob, nama, key, alasan) {
  const fd = new FormData(); fd.append('file', blob, nama);
  let res;
  try { res = await fetch(STK_API, { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd }); }
  catch (e) {
    const x = new Error('net');
    x.userMsg = 'Upload ke droptocdn gagal: browser tidak boleh menghubungi droptocdn langsung (CORS). ' + ({
      belum_dipasang: 'Pasang dulu fungsi "stiker-upload" di Supabase (Edge Functions), langkahnya ada di README bagian M.',
      jwt: 'Fungsi stiker-upload sudah ada tapi menolak: matikan "Enforce JWT Verification" di pengaturan fungsinya.',
      jaringan: 'Periksa koneksi internet, lalu coba lagi. Kalau tetap gagal, pasang fungsi "stiker-upload" (README bagian M).',
      balasan_aneh: 'Fungsi stiker-upload memberi balasan yang tidak dikenal; deploy ulang dengan isi file terbaru.'
    }[alasan] || 'Pasang fungsi "stiker-upload" (README bagian M).');
    throw x;
  }
  return { status: res.status, txt: await res.text() };
}
async function stkAddTemp(file, img) {
  let blob = file, nama = file.name || 'stiker.png';
  if (file.size > 2 * 1024 * 1024 || Math.max(img.naturalWidth, img.naturalHeight) > 1024) {
    const [w, h] = stkFit(img, 1024);
    blob = await stkBlob(stkCanvas(img, w, h), 'image/webp', 0.88); nama = 'stiker.webp';
    if (!blob) { const e = new Error('x'); e.userMsg = 'Gambar tidak bisa diproses.'; throw e; }
  }
  let up = await stkUploadEdge(blob, nama);
  if (up.error) return { error: up.error };
  if (up.off) {
    const k = await rpc('stiker_kunci', { p_token: tokenNow() });
    if (k.error) return { error: k.error };
    up = await stkUploadDirect(blob, nama, k.key, up.off);
  }
  const txt = up.txt || ''; let j = null; try { j = JSON.parse(txt); } catch (e) { /* bukan JSON */ }
  if (!(up.status >= 200 && up.status < 300)) { const x = new Error('http'); x.userMsg = `droptocdn menolak (${up.status}). ${String((j && (j.message || j.error)) || txt).slice(0, 120)}`; throw x; }
  const url = pickUrl(j) || (/^https:\/\/\S+$/.test(txt.trim()) ? txt.trim() : null);
  if (!url) { const x = new Error('url'); x.userMsg = 'Upload berhasil tapi alamat gambar tidak terbaca dari balasan droptocdn.'; throw x; }
  return rpc('stiker_tambah_sementara', { p_token: tokenNow(), p_url: url });
}
async function stkAddPerm(file, img, reso) {
  const f = { full: 1, '1/2': .5, '1/4': .25 }[reso] || 1;
  const w = img.naturalWidth, h = img.naturalHeight;
  let data;
  if (f === 1 && /^image\/(png|jpeg|webp|gif)$/.test(file.type)) data = await readDataUrl(file);   // full = asli
  else data = stkCanvas(img, w * f, h * f).toDataURL('image/webp', 0.92);
  if (data.length > STK_MAX_PERM) return { error: 'gambar_terlalu_besar' };
  const [tw, th] = stkFit(img, 128);
  const thumb = stkCanvas(img, tw, th).toDataURL('image/webp', 0.8);
  return rpc('stiker_tambah_tetap', { p_token: tokenNow(), p_data: data, p_thumb: thumb, p_reso: reso, p_lebar: Math.round(w * f), p_tinggi: Math.round(h * f) });
}

/* ---------- pengaturan stiker (Owner): API key droptocdn ---------- */
async function stkCfgOpen() {
  if (!isOwner()) return;
  const d = dlg('stkCfgDlg', `<form id="skcForm"><h2>Pengaturan stiker 7 hari</h2>
    <p class="hint">API key droptocdn disimpan di database dan dikirim ke akun yang sudah masuk saat mereka mengunggah stiker. Tidak ada di file website.</p>
    <label class="fld">API key droptocdn<input id="skcKey" type="password" autocomplete="off" spellcheck="false" placeholder="Memuat…" disabled></label>
    <label class="chk"><input type="checkbox" id="skcShow"> Tampilkan</label>
    <label class="fld">Domain gambar yang diterima (memuat teks ini)<input id="skcHost" autocomplete="off" spellcheck="false" placeholder="droptocdn" disabled></label>
    <p class="hint">Kosongkan domain = semua alamat https diterima. Isi bagian nama domain gambar dari droptocdn kalau berbeda.</p>
    <p class="err" id="skcErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="skcX">Tutup</button><button class="btn" id="skcSave" disabled>Simpan</button></div></form>`);
  $('#skcX').onclick = () => d.close();
  $('#skcShow').onchange = e => { $('#skcKey').type = e.target.checked ? 'text' : 'password'; };
  try {
    const r = await api('/rest/v1/stiker_pengaturan?select=kunci,nilai');
    const m = Object.fromEntries(r.map(x => [x.kunci, x.nilai]));
    $('#skcKey').value = m.droptocdn_key || ''; $('#skcHost').value = m.droptocdn_host === undefined ? 'droptocdn' : m.droptocdn_host;
    $('#skcKey').placeholder = 'Belum diisi'; $('#skcKey').disabled = false; $('#skcHost').disabled = false; $('#skcSave').disabled = false;
  } catch (e) { $('#skcErr').textContent = 'Gagal memuat. Login owner lagi dan pastikan chat-v3-setup.sql sudah dijalankan.'; }
  $('#skcForm').onsubmit = async e => {
    e.preventDefault();
    const set = async (kunci, nilai) => {
      const r = await api(`/rest/v1/stiker_pengaturan?kunci=eq.${kunci}`, { method: 'PATCH', body: { nilai }, headers: { Prefer: 'return=representation' } });
      if (!r || !r.length) await api('/rest/v1/stiker_pengaturan', { method: 'POST', body: { kunci, nilai } });
    };
    try { await set('droptocdn_key', $('#skcKey').value.trim()); await set('droptocdn_host', $('#skcHost').value.trim()); $('#skcErr').textContent = ''; d.close(); }
    catch (x) { $('#skcErr').textContent = 'Gagal menyimpan. Coba login owner lagi.'; }
  };
}
