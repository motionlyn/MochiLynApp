/* UPSCALING BIGJPG AI (v62): menu Home "M", halaman #bigjpg.
   - Alur: pilih gambar (maks 5 MB) -> diunggah ke DropToCDN (upCdn, lewat Edge Function upscale-upload) -> Edge Function "bigjpg" membuat tugas di
     https://bigjpg.com/api/task/ memakai API key Owner -> halaman mengecek status tiap beberapa detik -> hasil bisa diunduh / masuk riwayat.
   - API key (10 slot, batas bawaan 20 per key) diisi Owner di "Panel Owner" di halaman ini, disimpan di tabel bigjpg_kunci (bigjpg-setup.sql).
     Pemakaian dihitung 1 per tugas; kalau satu key habis, Edge Function otomatis pindah ke key berikutnya. Key tidak pernah dikirim ke browser pengguna.
   Memakai: app, esc, $, cfg, isOwner, tokenNow, chat, needLogin, getToken, rpc, api (app.js), upCdn (upscale.js), rwSimpan/rwTawar/rwRender (riwayat.js). */
'use strict';

const BJ_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/bigjpg';
const BJ_MAX = 5 * 1024 * 1024;
const BJ_SC = [[1, '2×'], [2, '4×'], [3, '8×'], [4, '16×']];
const BJ_NZ = [[-1, 'Tanpa'], [0, 'Rendah'], [1, 'Sedang'], [2, 'Tinggi'], [3, 'Tertinggi']];
const BJ = { file: null, url: '', busy: false, cancel: false, opt: { style: 'art', noise: 1, x2: 1 }, tid: '', hasil: '' };
const bjGet = k => { try { return localStorage.getItem('mbj:' + k); } catch (e) { return null; } };
const bjSet = (k, v) => { try { localStorage.setItem('mbj:' + k, v); } catch (e) { /* abaikan */ } };
const bjErr = m => { const e = new Error(m); e.userMsg = m; return e; };
const bjWait = ms => new Promise(r => setTimeout(r, ms));
const bjMB = n => (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB';

const BJ_PESAN = {
  sesi_habis: 'Sesi habis. Masuk lagi ke akun Chat dulu.',
  kuota_habis: 'Kuota semua API key Bigjpg sudah habis. Hubungi admin / owner.',
  url_salah: 'Alamat gambar dari DropToCDN tidak dikenali.',
  service_key_kosong: 'Fungsi bigjpg belum benar: SUPABASE_SERVICE_ROLE_KEY tidak terbaca di Edge Function.',
  database_gagal: 'Database bermasalah. Pastikan bigjpg-setup.sql sudah dijalankan.',
  tid_salah: 'ID tugas tidak valid.'
};

/* panggil Edge Function bigjpg. Mengembalikan objek JSON; melempar error kalau fungsi belum terpasang / jaringan mati */
async function bjCall(aksi, extra) {
  const h = { apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  let res;
  try { res = await fetch(BJ_EDGE, { method: 'POST', headers: h, body: JSON.stringify(Object.assign({ aksi, token: tokenNow() || '' }, extra || {})) }); }
  catch (e) { throw bjErr('Tidak bisa menghubungi server. Cek internet kamu.'); }
  if (res.status === 404) throw bjErr('Fungsi "bigjpg" belum terpasang di Supabase (README bagian AY).');
  if (res.status === 401 || res.status === 403) throw bjErr('Fungsi "bigjpg" menolak: matikan "Enforce JWT Verification" di pengaturan fungsinya.');
  const j = await res.json().catch(() => null);
  if (!j) throw bjErr('Balasan fungsi "bigjpg" tidak terbaca.');
  return j;
}
function bjErrJ(j) {
  if (j.error === 'bigjpg_menolak') return 'Bigjpg menolak gambar ini: ' + (j.detail || 'tanpa keterangan') + '. Kuota tidak terpakai.';
  if (j.error === 'bigjpg_tidak_terjangkau') return 'Server Bigjpg tidak terjangkau. Coba lagi nanti. ' + (j.detail || '');
  if (j.error === 'kuota_habis' && j.detail) return BJ_PESAN.kuota_habis + ' (Terakhir dari Bigjpg: ' + j.detail + ')';
  return BJ_PESAN[j.error] || ('Fungsi bigjpg bermasalah: ' + (j.detail || j.error));
}

/* v63: menu ini sengaja DITUTUP untuk semua orang (langganan API Bigjpg belum diperpanjang). Pengguna melihat alasan "sedang diperbaiki (fix)".
   Setelah API Bigjpg aktif lagi: ubah BJ_TUTUP jadi false (kode asli di bawah tidak diubah), lalu ganti label tile M di app.js. */
const BJ_TUTUP = true;

/* ---------- halaman ---------- */
function viewBigjpg() {
  if (BJ_TUTUP) {
    document.title = 'Upscaling Bigjpg AI [Fix]';
    app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Upscaling Bigjpg AI <span class="bj-b habis">Fix</span></h1>
      <section class="notice up-box"><h2>Sedang diperbaiki</h2>
        <p>Menu ini ditutup sementara karena sedang dalam perbaikan (fix). Coba lagi nanti.</p>
        <p class="hint">Sementara itu kamu bisa pakai menu <a href="#bigjpg2">Upscaling Bigjpg v2</a> atau <a href="#upscale">Upscaling WebGL</a>.</p></section>`;
    return;
  }
  document.title = 'Upscaling Bigjpg AI';
  bjCleanup(true);
  const sv = k => bjGet(k);
  BJ.opt = { style: sv('style') === 'photo' ? 'photo' : 'art', noise: sv('noise') === null ? 1 : +sv('noise'), x2: +sv('x2') || 1 };
  if (!BJ_NZ.some(n => n[0] === BJ.opt.noise)) BJ.opt.noise = 1; if (!BJ_SC.some(s => s[0] === BJ.opt.x2)) BJ.opt.x2 = 1;
  const seg = (id, arr, cur) => `<div class="up-seg" id="${id}">${arr.map(([v, t]) => `<button type="button" class="mini${String(v) === String(cur) ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}</div>`;
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Upscaling Bigjpg AI</h1>
    <p class="hint">Perbesar gambar dengan AI Bigjpg (hasil jauh lebih halus dari upscale biasa). Gambar maks <b>5 MB</b> (JPG / PNG / WebP) diunggah ke DropToCDN dulu, lalu Bigjpg yang memprosesnya di servernya. Perlu masuk akun Chat. Tunggu sampai selesai, jangan tutup tab.</p>
    <section class="notice up-box">
      <div id="bjSisa" class="bj-sisa">Sisa kuota: memuat…</div>
      <label class="fld">Pilih gambar (maks 5 MB)<input type="file" id="bjFile" accept="image/jpeg,image/png,image/webp"></label>
      <div id="bjInfo" class="hint"></div>
      <div class="up-grp"><b>Gaya gambar</b>${seg('bjStyle', [['art', 'Ilustrasi / anime'], ['photo', 'Foto']], BJ.opt.style)}</div>
      <div class="up-grp"><b>Perbesar</b>${seg('bjSc', BJ_SC, BJ.opt.x2)}<p class="hint">8× dan 16× hanya berhasil kalau paket akun Bigjpg milik API key itu mengizinkan. Kalau ditolak, kuota tidak terpakai.</p></div>
      <div class="up-grp"><b>Kurangi noise</b>${seg('bjNz', BJ_NZ, BJ.opt.noise)}</div>
      <div class="up-row"><button type="button" class="btn" id="bjGo" disabled>▶ Unggah &amp; upscale</button><button type="button" class="mini" id="bjStop" hidden>■ Berhenti menunggu</button></div>
      <div id="bjSt" class="note" aria-live="polite"></div>
      <div id="bjRes"></div>
    </section>
    <section class="notice up-box"><h2>Riwayat Bigjpg</h2><div id="bjHist"></div></section>
    <section id="bjOwn"></section>`;
  const segOn = (id, key, num) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => {
    if (BJ.busy) return; BJ.opt[key] = num ? +b.dataset.v : b.dataset.v; bjSet(key, BJ.opt[key]);
    document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b));
  });
  segOn('bjStyle', 'style', false); segOn('bjSc', 'x2', true); segOn('bjNz', 'noise', true);
  $('#bjFile').onchange = e => bjPick(e.target.files && e.target.files[0]);
  $('#bjGo').onclick = () => bjStart();
  $('#bjStop').onclick = () => { BJ.cancel = true; };
  rwRender($('#bjHist'), 'Bigjpg');
  bjSisa();
  if (isOwner()) bjOwner();
}
async function bjSisa() {
  const el = $('#bjSisa'); if (!el) return;
  try {
    const r = await rpc('bigjpg_sisa', {});
    if (!r || typeof r.sisa !== 'number') throw new Error('x');
    el.innerHTML = r.key_isi ? `Sisa kuota Bigjpg: <b>${r.sisa}</b> gambar <span class="hint">(${r.key_aktif} API key masih aktif)</span>` : 'API key Bigjpg belum diisi owner.';
    el.classList.toggle('bj-habis', r.sisa <= 0);
  } catch (e) { el.textContent = 'Sisa kuota tidak bisa dibaca (jalankan bigjpg-setup.sql di Supabase).'; }
}
function bjCleanup(all) {
  if (BJ.url) { URL.revokeObjectURL(BJ.url); BJ.url = ''; }
  if (all) { BJ.file = null; BJ.cancel = true; }
}
window.addEventListener('hashchange', () => { if (location.hash !== '#bigjpg') bjCleanup(true); });
const bjSt = t => { const e = $('#bjSt'); if (e) e.textContent = t; };
function bjBusy(b) { BJ.busy = b; const g = $('#bjGo'), s = $('#bjStop'), f = $('#bjFile'); if (g) g.disabled = b || !BJ.file; if (s) s.hidden = !b; if (f) f.disabled = b; }

async function bjPick(f) {
  if (BJ.busy) return;
  bjCleanup(false); BJ.file = null; $('#bjRes').innerHTML = ''; bjSt(''); $('#bjGo').disabled = true; $('#bjInfo').textContent = '';
  if (!f) return;
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { bjSt('Hanya gambar JPG, PNG, atau WebP.'); return; }
  if (f.size > BJ_MAX) { bjSt(`Gambar ${bjMB(f.size)} terlalu besar. Maksimal 5 MB.`); return; }
  BJ.url = URL.createObjectURL(f);
  try { const im = new Image(); im.src = BJ.url; await im.decode(); $('#bjInfo').innerHTML = `<img class="up-out" style="max-width:180px;max-height:140px" alt="Pratinjau" src="${BJ.url}"><br>${im.naturalWidth}×${im.naturalHeight} · ${bjMB(f.size)}`; }
  catch (e) { BJ.url = ''; bjSt('Gambar tidak bisa dibaca browser ini.'); return; }
  BJ.file = f; $('#bjGo').disabled = false;
}

async function bjStart() {
  if (BJ.busy || !BJ.file) return;
  if (!isOwner() && !chat) { if (typeof needLogin === 'function') needLogin('Masuk atau daftar dulu untuk memakai Upscaling Bigjpg AI.'); bjSt('Masuk akun Chat dulu.'); return; }
  BJ.cancel = false; bjBusy(true); $('#bjRes').innerHTML = '';
  try {
    bjSt('1/3 Mengunggah gambar ke DropToCDN (' + bjMB(BJ.file.size) + ')…');
    const src = await upCdn(BJ.file, BJ.file.name || 'gambar.png', true);
    if (BJ.cancel) { bjSt('Dihentikan.'); return; }
    bjSt('2/3 Mengirim ke Bigjpg…');
    const o = BJ.opt;
    const j = await bjCall('buat', { url: src, style: o.style, noise: String(o.noise), x2: String(o.x2), file_name: BJ.file.name || '' });
    if (j.error) throw bjErr(bjErrJ(j));
    BJ.tid = j.tid; bjSisa();
    const t0 = Date.now(); let wait = 3000;
    for (;;) {
      if (BJ.cancel) { bjSt(`Berhenti menunggu. Tugas ${j.tid} tetap berjalan di Bigjpg dan kuota tetap terpakai.`); return; }
      const sec = Math.round((Date.now() - t0) / 1000);
      bjSt(`3/3 Bigjpg memproses (key #${j.key_no}, ${sec} dtk)… jangan tutup tab.`);
      await bjWait(wait); wait = Math.min(wait + 1000, 6000);
      if (Date.now() - t0 > 15 * 60 * 1000) throw bjErr(`Lebih dari 15 menit belum selesai. ID tugas: ${j.tid} (cek lagi nanti).`);
      let c; try { c = await bjCall('cek', { tid: j.tid }); } catch (e) { continue; /* gangguan sesaat: coba lagi */ }
      if (c.error) throw bjErr(bjErrJ(c));
      const d = c.data && c.data[j.tid];
      if (!d) continue;
      const st = String(d.status || '');
      if (st === 'success' && d.url) { await bjHasil(d, src); return; }
      if (st === 'error' || st === 'fail' || st === 'failed') throw bjErr('Bigjpg gagal memproses gambar ini' + (d.info ? ': ' + d.info : '') + '.');
    }
  } catch (e) { bjSt('⚠ ' + (e && e.userMsg ? e.userMsg : 'Gagal: ' + (e && e.message || e))); }
  finally { bjBusy(false); bjSisa(); }
}

async function bjHasil(d, src) {
  const url = String(d.url);
  BJ.hasil = url;
  bjSt('Selesai ✓');
  const ext = (url.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [, 'png'])[1].toLowerCase().replace('jpeg', 'jpg');
  const sc = (BJ_SC.find(s => s[0] === BJ.opt.x2) || [0, ''])[1];
  $('#bjRes').innerHTML = `<img class="up-out" alt="Hasil Bigjpg" src="${esc(url)}" referrerpolicy="no-referrer">
    <div class="up-row"><a class="btn" id="bjDl" href="${esc(url)}" target="_blank" rel="noopener" download>⬇ Unduh</a><button type="button" class="mini" id="bjDel">Hapus dari server Bigjpg</button></div>
    <div class="hint">Link hasil di Bigjpg: <a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a><br>Link ini tidak permanen (Bigjpg menghapusnya setelah beberapa waktu), jadi unduh / simpan hasilnya.</div>
    <div id="bjUpO" class="hint">Menyimpan ke riwayat…</div>`;
  $('#bjDel').onclick = async e => {
    const b = e.target; b.disabled = true; b.textContent = 'Menghapus…';
    try { const r = await bjCall('hapus', { tid: BJ.tid }); b.textContent = r.error ? 'Gagal menghapus' : 'Terhapus di Bigjpg ✓'; } catch (x) { b.textContent = 'Gagal menghapus'; }
  };
  // simpan ke riwayat browser (hanya kalau Bigjpg mengizinkan browser mengambil filenya; kalau tidak, cukup lewat link)
  try {
    const res = await fetch(url); if (!res.ok) throw new Error('x');
    const blob = await res.blob();
    const kode = rwKode(), nama = `MochiLyn-Bigjpg-${kode}.${ext}`;
    const bu = URL.createObjectURL(blob); const a = $('#bjDl'); if (a) { a.href = bu; a.removeAttribute('target'); a.setAttribute('download', nama); }
    const s = await rwSimpan('Bigjpg', blob, ext, { info: `${sc}, ${BJ.opt.style === 'photo' ? 'foto' : 'ilustrasi'}, noise ${BJ.opt.noise}` }, kode);
    const o = $('#bjUpO'); if (o) { o.textContent = s.pesan; rwTawar(o, s.rec, 'Bigjpg', $('#bjHist')); }
    rwRender($('#bjHist'), 'Bigjpg');
  } catch (e) { const o = $('#bjUpO'); if (o) o.textContent = 'Tidak masuk riwayat (browser tidak boleh mengambil file langsung dari Bigjpg). Pakai tombol Unduh / link di atas.'; }
}

/* ---------- Panel Owner: 10 API key + hitung sisa ---------- */
async function bjOwner() {
  const box = $('#bjOwn'); if (!box) return;
  box.innerHTML = '<section class="notice up-box"><h2>Panel Owner: API key Bigjpg</h2><p class="note">Memuat…</p></section>';
  let rows;
  try { rows = await api('/rest/v1/bigjpg_kunci?select=*&order=slot'); if (!Array.isArray(rows)) throw new Error('x'); }
  catch (e) { box.innerHTML = '<section class="notice up-box"><h2>Panel Owner: API key Bigjpg</h2><p class="err">Gagal memuat. Jalankan bigjpg-setup.sql di Supabase dan pastikan kamu login Owner.</p></section>'; return; }
  const tot = rows.reduce((a, r) => a + (r.kunci && !r.bermasalah ? Math.max(0, r.batas - r.terpakai) : 0), 0);
  const aktif = rows.find(r => r.kunci && !r.bermasalah && r.terpakai < r.batas);
  box.innerHTML = `<section class="notice up-box"><h2>Panel Owner: API key Bigjpg</h2>
    <p class="hint">Isi sampai 10 API key Bigjpg. Tiap key punya batas (bawaan 20 gambar). Dipakai berurutan dari Key 1: kalau habis otomatis pindah ke key berikutnya. Pemakaian dihitung 1 per gambar oleh website ini (bukan dibaca dari Bigjpg), jadi kalau kamu memakai key itu di tempat lain, ubah kolom "Terpakai" manual. Key hanya bisa dibaca Owner.</p>
    <p class="bj-sisa"><b>Total sisa: ${tot}</b> gambar${aktif ? ` · sedang dipakai: Key ${aktif.slot} (sisa ${aktif.batas - aktif.terpakai})` : ' · tidak ada key yang bisa dipakai'}</p>
    <label class="chk"><input type="checkbox" id="bjShow"> Tampilkan key</label>
    <div id="bjRows">${rows.map(r => {
      const sisa = Math.max(0, r.batas - r.terpakai);
      const st = !r.kunci ? ['kosong', 'Kosong'] : r.bermasalah ? ['rusak', 'Bermasalah'] : sisa <= 0 ? ['habis', 'Habis'] : ['ok', 'Aktif'];
      return `<div class="bj-key" data-slot="${r.slot}">
        <div class="bj-kh"><b>Key ${r.slot}</b> <span class="bj-b ${st[0]}">${st[1]}</span> <span class="hint">sisa ${r.kunci ? sisa : '-'} / ${r.batas}</span></div>
        <div class="up-row"><label class="fld">Label<input class="bj-l" maxlength="40" value="${esc(r.label)}" placeholder="mis. akun email 1"></label>
          <label class="fld">API key<input class="bj-k" type="password" autocomplete="off" spellcheck="false" value="${esc(r.kunci)}" placeholder="Belum diisi"></label></div>
        <div class="up-row"><label class="fld">Batas<input class="bj-m" type="number" min="0" max="100000" value="${r.batas}"></label>
          <label class="fld">Terpakai<input class="bj-u" type="number" min="0" max="100000" value="${r.terpakai}"></label>
          <button type="button" class="mini" data-a="save">Simpan</button><button type="button" class="mini" data-a="reset">Reset terpakai</button><button type="button" class="mini danger" data-a="clear">Kosongkan</button></div>
        ${r.catatan ? `<p class="hint">Catatan: ${esc(r.catatan)}</p>` : ''}<p class="err bj-e" role="alert"></p></div>`;
    }).join('')}</div></section>`;
  $('#bjShow').onchange = e => document.querySelectorAll('#bjRows .bj-k').forEach(i => { i.type = e.target.checked ? 'text' : 'password'; });
  $('#bjRows').onclick = async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const row = b.closest('.bj-key'), slot = +row.dataset.slot, err = row.querySelector('.bj-e');
    const body = { diubah: new Date().toISOString() };
    const num = (sel, def) => { const v = parseInt(row.querySelector(sel).value, 10); return Number.isFinite(v) && v >= 0 ? v : def; };
    if (b.dataset.a === 'save') {
      body.label = row.querySelector('.bj-l').value.trim(); body.kunci = row.querySelector('.bj-k').value.trim();
      body.batas = num('.bj-m', 20); body.terpakai = num('.bj-u', 0); body.bermasalah = false; body.catatan = '';
    } else if (b.dataset.a === 'reset') { body.terpakai = 0; body.bermasalah = false; body.catatan = ''; }
    else if (b.dataset.a === 'clear') { if (!(await konfirm(`Kosongkan Key ${slot}?`))) return; body.label = ''; body.kunci = ''; body.terpakai = 0; body.bermasalah = false; body.catatan = ''; }
    b.disabled = true; err.textContent = '';
    try { await api(`/rest/v1/bigjpg_kunci?slot=eq.${slot}`, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }); await bjOwner(); bjSisa(); }
    catch (x) { b.disabled = false; err.textContent = 'Gagal menyimpan. Coba login Owner lagi.'; }
  };
}
