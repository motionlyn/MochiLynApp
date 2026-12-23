/* REAL-ESRGAN (v219, unduh via proxy v221): halaman #esrgan, upscale gambar 2× / 4× pakai Real-ESRGAN yang jalan di server bot (folder esrgan-bot/, VM Instabox / panel; CPU saja), tersambung lewat Supabase (esrgan-setup.sql).
   - Pengguna (akun Chat atau Owner): pilih gambar > model (Cepat / HD Kualitas) > skala (2× / 4×) > format > Upscale. Gambar diunggah ke CDN Zass (cdn.zass.in) dulu: langsung dari browser, kalau diblokir CORS lewat Edge Function esrgan-upload. Bot mengambilnya, hasil diunggah bot ke CDN Zass juga.
   - Hasil disimpan juga di Riwayat browser (IndexedDB, tipe "Real-ESRGAN"), nama MochiLyn-Real-ESRGAN-<kode>.<ekstensi>.
   - Pekerjaan berjalan di server: kalau tab ditutup, buka menu ini lagi dan prosesnya dilanjutkan dipantau (job terakhir diingat di perangkat ini).
   - Owner (halaman yang sama): token bot, jatah harian, batas ukuran / piksel, antrean, log.
   Memakai: app, esc, $, rpc, isOwner, tokenNow, chat, needLogin (app.js / saldo.js), kabar, konfirm (dialog.js), getToken (app.js), rwKode, rwSimpan, rwRender (riwayat.js). */
'use strict';

const ESR = { tok: 0, st: null, file: null, w: 0, h: 0, busy: false, cancel: false, jobId: 0, opt: { model: 'cepat', skala: '2', format: 'png' }, resUrl: '', orgUrl: '', own: null, ownBuilt: false, ownTok: 0, msgT: 0 };
const ESR_ERR = {
  belum_masuk: 'Masuk dulu dengan akun Chat untuk memakai Real-ESRGAN.', ditutup: 'Real-ESRGAN sedang ditutup oleh Owner.', bot_mati: 'Server bot sedang offline. Coba lagi nanti.',
  opsi_tidak_valid: 'Pilihan tidak valid atau ukuran gambar tidak terbaca.', model_belum_siap: 'Model itu belum siap di server (masih diunduh). Coba model lain atau tunggu sebentar.',
  link_tidak_valid: 'Link gambar tidak valid.', link_tidak_aman: 'Link gambar tidak diizinkan.', masih_ada_proses: 'Kamu masih punya proses berjalan. Tunggu selesai atau batalkan dulu.',
  antrean_penuh: 'Antrean penuh, coba lagi sebentar.', bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', token_belum_dibuat: 'Buat token bot dulu.', tidak_ada_permintaan: 'Belum ada permintaan dari bot (atau sudah lewat 2 menit). Tunggu bot meminta lagi, lalu coba lagi.',
  harian_tidak_valid: 'Jatah harian harus 0 - 500 (0 = tanpa batas).', mb_tidak_valid: 'Ukuran maksimal harus 1 - 50 MB.', kpx_cepat_tidak_valid: 'Batas piksel model Cepat harus 50 - 4000 (ribu piksel).',
  kpx_hd_tidak_valid: 'Batas piksel model HD harus 25 - 2000 (ribu piksel).', tidak_ada: 'Pekerjaan tidak ditemukan.', token_tidak_valid: 'Token harus 16 - 100 karakter: huruf, angka, _ atau - (tanpa spasi).'
};
const esrErr = r => r.error === 'batas_harian' ? `Jatah ${r.harian} gambar per 24 jam sudah habis. Coba lagi sekitar ${r.ulang_menit} menit lagi.`
  : r.error === 'diblokir' ? `Akunmu diblokir sementara. Sisa sekitar ${r.sisa} menit.`
  : r.error === 'terlalu_besar' ? `Gambar terlalu besar untuk model ini (maks ± ${r.batas_kpx} ribu piksel). Perkecil dulu atau pakai model Cepat.` : (ESR_ERR[r.error] || ('Gagal: ' + r.error));
const esrNet = e => { const t = String((e && e.message) || e); return /esr_|PGRST202|Could not find the function|404/.test(t) ? 'Fungsi database belum ada. Jalankan esrgan-setup.sql di Supabase (SQL Editor).' : 'Koneksi bermasalah: ' + t.slice(0, 120); };
const esrWait = ms => new Promise(r => setTimeout(r, ms));
const esrMB = n => n >= 1048576 ? (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const esrLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };
const esrAktif = () => location.hash === '#esrgan';
const esrJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };
const esrMime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
// v221: ambil file hasil dari CDN Zass. CDN tidak mengirim header CORS, jadi browser sering memblokir fetch langsung.
//   Urutan: langsung dulu (kalau CDN mengizinkan), lalu lewat proxy GET di Edge Function esrgan-upload (deploy ulang fungsi itu, tanpa SQL).
async function esrAmbil(url) {
  try { const r = await fetch(url); if (r.ok) return await r.blob(); } catch (e) { /* kemungkinan CORS: pakai proxy */ }
  try { const r = await fetch((cfg.SUPABASE_URL || '') + '/functions/v1/esrgan-upload?u=' + encodeURIComponent(url)); if (r.ok) return await r.blob(); } catch (e) { /* lanjut */ }
  return (await mdFetchCdn(url)).blob();   // v231: md-dl / scrape-fetch (media)
}

function esrMsg(t, bad) { const el = $('#esrMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; }

function viewEsrgan() {
  document.title = 'Real-ESRGAN – MochiLyn';
  ESR.tok++; ESR.st = null; ESR.file = null; ESR.w = ESR.h = 0; ESR.busy = false; ESR.cancel = true; ESR.own = null; ESR.ownBuilt = false;
  if (ESR.resUrl) { URL.revokeObjectURL(ESR.resUrl); ESR.resUrl = ''; } if (ESR.orgUrl) { URL.revokeObjectURL(ESR.orgUrl); ESR.orgUrl = ''; }
  const sv = (k, ok, d) => { const v = esrLS('esr:' + k); return ok.includes(v) ? v : d; };
  ESR.opt = { model: sv('model', ['cepat', 'hd'], 'cepat'), skala: sv('skala', ['2', '4'], '2'), format: sv('format', ['png', 'jpg', 'webp'], 'png') };
  const seg = (id, arr, cur) => `<div class="up-seg" id="${id}">${arr.map(([v, t]) => `<button type="button" class="mini${String(v) === String(cur) ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}</div>`;
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Real-ESRGAN</h1>
  <p class="hint">Perbesar &amp; pertajam gambar pakai AI Real-ESRGAN (foto &amp; anime) yang jalan di server MochiLyn, bukan di HP kamu. Format JPG / PNG / WebP. Hasil masuk Riwayat browser dan punya link CDN Zass. Perlu masuk akun Chat.</p>
  <section class="notice up-box">
    <div id="esrSt" class="wa-badge"><i></i><span>Memeriksa server…</span></div><p class="hint" id="esrStInfo"></p>
    <label class="fld">Pilih gambar<input type="file" id="esrFile" accept="image/jpeg,image/png,image/webp"></label>
    <div id="esrInfo" class="hint"></div>
    <div class="up-grp"><b>Model</b>${seg('esrModel', [['cepat', 'Cepat (foto &amp; anime)'], ['hd', 'HD Kualitas (lambat)']], ESR.opt.model)}</div>
    <div class="up-grp"><b>Perbesar</b>${seg('esrSkala', [['2', '2×'], ['4', '4×']], ESR.opt.skala)}</div>
    <div class="up-grp"><b>Format hasil</b>${seg('esrFmt', [['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']], ESR.opt.format)}</div>
    <div class="up-row"><button type="button" class="btn" id="esrGo" disabled>▶ Upscale</button><button type="button" class="mini" id="esrStop" hidden>■ Batalkan</button></div>
    <progress id="esrPg" class="esr-pg" max="100" value="0" hidden></progress>
    <p id="esrMsg" class="hint" aria-live="polite"></p>
    <div id="esrRes"></div>
  </section>
  <section class="notice up-box"><h2>Riwayat Real-ESRGAN</h2><div id="esrHist"></div></section>
  <div id="esrOwn"></div>`;
  const segOn = (id, key) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => {
    if (ESR.busy) return; ESR.opt[key] = b.dataset.v; esrLS('esr:' + key, b.dataset.v);
    document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); esrCekFile();
  });
  segOn('esrModel', 'model'); segOn('esrSkala', 'skala'); segOn('esrFmt', 'format');
  $('#esrFile').onchange = e => esrPick(e.target.files && e.target.files[0]);
  $('#esrGo').onclick = () => esrStart();
  $('#esrStop').onclick = () => esrBatal();
  rwRender($('#esrHist'), 'Real-ESRGAN');
  if (isOwner()) esrOwnInit();
  esrStLoop(ESR.tok);
  const my = ESR.tok, j = +esrLS('esr:job') || 0;
  if (j && (isOwner() || chat)) { ESR.busy = true; ESR.cancel = false; esrBusyUi(true); esrIkuti(j, my).finally(() => { if (my === ESR.tok) { ESR.busy = false; esrBusyUi(false); } }); }
}

/* ---------- status server ---------- */
async function esrStLoop(my) {
  if (my !== ESR.tok || !esrAktif()) return;
  try { ESR.st = await rpc('esr_status', { p_token: tokenNow() }); if (my === ESR.tok) { esrPaintSt(); esrCekFile(); } }
  catch (e) { const el = $('#esrSt'); if (el && my === ESR.tok) { el.className = 'wa-badge'; el.innerHTML = '<i></i><span>' + esc(esrNet(e)) + '</span>'; } }
  setTimeout(() => esrStLoop(my), document.hidden ? 30000 : 12000);
}
function esrPaintSt() {
  const s = ESR.st, el = $('#esrSt'); if (!s || !el) return;
  let cls = '', t;
  if (!s.siap) t = 'Real-ESRGAN belum disambungkan ke server (Owner: buat token bot di Pengaturan Owner).';
  else if (!s.aktif && !s.owner) t = 'Real-ESRGAN sedang ditutup oleh Owner.';
  else if (!s.bot_online) t = 'Server bot offline. Coba lagi nanti.';
  else if (!(s.model || []).length) { cls = 'wa-wait'; t = 'Bot online, model AI masih diunduh ke server. Tunggu sebentar.'; }
  else { cls = 'wa-ok'; t = 'Server online'; }
  el.className = 'wa-badge ' + cls; el.innerHTML = '<i></i><span>' + esc(t) + '</span>';
  const bits = [];
  if (s.siap && s.bot_online) {
    bits.push('Model siap: ' + ((s.model || []).map(m => m === 'hd' ? 'HD Kualitas' : 'Cepat').join(', ') || 'belum ada'));
    if (s.antrean) bits.push('antrean: ' + s.antrean);
    if (!s.owner && s.harian > 0) bits.push(`jatahmu: ${s.terpakai}/${s.harian} per 24 jam`);
    bits.push(`maks ${s.maks_mb} MB`, `Cepat ± ${s.maks_kpx_cepat} ribu piksel`, `HD ± ${s.maks_kpx_hd} ribu piksel`);
  }
  const inf = $('#esrStInfo'); if (inf) inf.textContent = bits.join(' · ');
}

/* ---------- pilih & cek gambar ---------- */
function esrBatas() { const s = ESR.st; if (!s) return 0; return (ESR.opt.model === 'hd' ? s.maks_kpx_hd : s.maks_kpx_cepat) * 1000; }
function esrPick(f) {
  ESR.file = null; ESR.w = ESR.h = 0;
  if (ESR.orgUrl) { URL.revokeObjectURL(ESR.orgUrl); ESR.orgUrl = ''; }
  const info = $('#esrInfo'); if (!f) { if (info) info.textContent = ''; return esrCekFile(); }
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { info.textContent = '❌ Format harus JPG, PNG, atau WebP.'; return esrCekFile(); }
  ESR.orgUrl = URL.createObjectURL(f);
  const im = new Image();
  im.onload = () => { ESR.file = f; ESR.w = im.naturalWidth; ESR.h = im.naturalHeight; esrCekFile(); };
  im.onerror = () => { info.textContent = '❌ Gambar tidak bisa dibaca.'; esrCekFile(); };
  im.src = ESR.orgUrl;
}
function esrCekFile() {
  const info = $('#esrInfo'), go = $('#esrGo'); if (!info || !go) return;
  const f = ESR.file, s = ESR.st; let ok = !!f, t = '';
  if (f) {
    const sk = +ESR.opt.skala; t = `${ESR.w}×${ESR.h}px · ${esrMB(f.size)} → hasil ${ESR.w * sk}×${ESR.h * sk}px`;
    if (s) {
      if (f.size > s.maks_mb * 1048576) { ok = false; t = `❌ Ukuran ${esrMB(f.size)} melebihi batas ${s.maks_mb} MB.`; }
      else if (!s.owner && ESR.w * ESR.h > esrBatas()) { ok = false; t = `❌ ${ESR.w}×${ESR.h}px terlalu besar untuk model ini (maks ± ${Math.round(esrBatas() / 1000)} ribu piksel). Perkecil gambar atau pakai model Cepat.`; }
      else if ((s.model || []).length && !s.model.includes(ESR.opt.model)) { ok = false; t += ' · ⚠ model ini belum siap di server'; }
    }
  }
  info.textContent = t;
  go.disabled = ESR.busy || !ok || !s || !s.siap || !s.bot_online || (!s.aktif && !s.owner);
}
function esrBusyUi(b) {
  const go = $('#esrGo'), st = $('#esrStop'), pg = $('#esrPg'); if (go) go.disabled = b || go.disabled;
  if (st) st.hidden = !b; if (pg) pg.hidden = !b;
  document.querySelectorAll('#esrModel button,#esrSkala button,#esrFmt button,#esrFile').forEach(x => { x.disabled = !!b; });
  if (!b) esrCekFile();
}

/* ---------- unggah gambar masuk ke CDN Zass ---------- */
const ESR_ZASS = 'https://cdn.zass.in';
const esrUpErr = m => { const e = new Error(m); e.userMsg = m; return e; };
const ESR_UP_ERR = { file_terlalu_besar: 'Gambar terlalu besar (maks 50 MB).', bukan_gambar: 'Hanya JPG / PNG / WebP.', file_kosong: 'File kosong.', belum_masuk: 'Sesi habis. Masuk lagi ke akun Chat.', diblokir: 'Akunmu diblokir sementara.', database_gagal: 'Database tidak bisa dihubungi.' };
async function esrUpload(blob, nama) {
  if (!isOwner() && !chat) { needLogin('Masuk atau daftar dulu untuk memakai Real-ESRGAN.'); throw esrUpErr('Belum masuk akun Chat.'); }
  // 1) langsung dari browser ke CDN Zass (jalan kalau CDN mengizinkan CORS)
  try {
    const fd = new FormData(); fd.append('file', blob, nama);
    const r = await fetch(ESR_ZASS + '/upload', { method: 'POST', body: fd });
    const j = await r.json().catch(() => null);
    if (j && j.success !== false && typeof j.url === 'string' && /^https:\/\/\S{6,300}$/.test(j.url)) return j.url;
  } catch (e) { /* kemungkinan CORS: pakai Edge Function */ }
  // 2) cadangan: lewat Edge Function esrgan-upload (server yang meneruskan ke CDN Zass)
  const fd = new FormData(); fd.append('file', blob, nama); fd.append('token', tokenNow() || '');
  const h = { apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  let res; try { res = await fetch((cfg.SUPABASE_URL || '') + '/functions/v1/esrgan-upload', { method: 'POST', headers: h, body: fd }); } catch (e) { throw esrUpErr('Tidak bisa terhubung ke CDN Zass maupun server. Cek koneksi.'); }
  if (res.status === 404) throw esrUpErr('CDN Zass menolak unggahan dari browser (CORS). Owner: pasang Edge Function "esrgan-upload" (README.txt bagian v219).');
  if (res.status === 401 || res.status === 403) throw esrUpErr('Edge Function esrgan-upload menolak (JWT). Matikan "Enforce JWT Verification" di fungsi itu.');
  const j = await res.json().catch(() => null);
  if (!j) throw esrUpErr('Balasan server tidak terbaca.');
  if (j.url) return j.url;
  throw esrUpErr(j.error === 'zass_gagal' ? 'CDN Zass menolak gambar: ' + (j.detail || '') : (ESR_UP_ERR[j.error] || ('Unggah gagal: ' + (j.detail || j.error))));
}

/* ---------- kirim & pantau ---------- */
async function esrStart() {
  if (!isOwner() && !chat) return needLogin('Masuk atau daftar dulu untuk memakai Real-ESRGAN.');
  if (ESR.busy || !ESR.file) return; const my = ESR.tok, f = ESR.file, o = { ...ESR.opt };
  ESR.busy = true; ESR.cancel = false; esrBusyUi(true); $('#esrRes').innerHTML = ''; const pg = $('#esrPg'); pg.value = 0;
  try {
    esrMsg('Mengunggah gambar ke CDN Zass…');
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
    const url = await esrUpload(f, `esr-${Date.now()}.${ext}`);
    if (my !== ESR.tok) return;
    esrMsg('Mengirim ke server…');
    const r = await rpc('esr_kirim', { p_token: tokenNow(), p_url: url, p_opsi: { model: o.model, skala: +o.skala, format: o.format, w: ESR.w, h: ESR.h } });
    if (r.error) { esrMsg(esrErr(r), true); return; }
    esrLS('esr:job', String(r.id)); await esrIkuti(r.id, my, o);
  } catch (e) { if (my === ESR.tok) esrMsg((e && e.userMsg) || esrNet(e), true); }
  finally { if (my === ESR.tok) { ESR.busy = false; esrBusyUi(false); } }
}
async function esrBatal() {
  ESR.cancel = true; const id = +esrLS('esr:job') || ESR.jobId;
  if (id) { try { await rpc('esr_batal', { p_token: tokenNow(), p_id: id }); } catch (e) { /* abaikan */ } }
  esrMsg('Membatalkan…');
}
async function esrIkuti(id, my, o) {
  ESR.jobId = id; let gagalBeruntun = 0;
  for (;;) {
    if (my !== ESR.tok || !esrAktif()) return;
    let r;
    try { r = await rpc('esr_cek', { p_token: tokenNow(), p_id: id }); gagalBeruntun = 0; }
    catch (e) { if (++gagalBeruntun > 10) { esrMsg(esrNet(e), true); return; } await esrWait(3000); continue; }
    if (my !== ESR.tok) return;
    if (r.error) { esrLS('esr:job', null); if (r.error !== 'tidak_ada') esrMsg(esrErr(r), true); return; }
    const pg = $('#esrPg'); if (pg) pg.value = r.persen || 0;
    if (r.status === 'baru') esrMsg(r.bot_online ? `Menunggu giliran… antrean ke-${r.posisi || 1}` : 'Menunggu server bot menyala…');
    else if (r.status === 'jalan') esrMsg(`${r.pesan || 'Memproses…'} (${Math.round(r.persen || 0)}%). Jangan tutup tab, atau buka menu ini lagi nanti.`);
    else {
      esrLS('esr:job', null);
      if (r.status === 'selesai' && r.hasil) { esrMsg('Selesai ✓'); await esrHasil(r.hasil, o); }
      else if (r.status === 'batal') esrMsg('Dibatalkan.');
      else esrMsg('❌ ' + (r.pesan || 'Gagal memproses gambar.'), true);
      return;
    }
    await esrWait(r.status === 'baru' ? 2500 : 2000);
  }
}

/* ---------- hasil ---------- */
async function esrHasil(h, o) {
  const box = $('#esrRes'); if (!box) return;
  const sk = h.skala || (o && +o.skala) || 2, ext = h.format || 'png', kode = rwKode(), nama = `MochiLyn_UpEsrgan_${kode}.${ext}`;
  const info = `${h.w0}×${h.h0} → ${h.w}×${h.h}px · ${esrMB(h.ukuran || 0)} · ${h.model === 'hd' ? 'HD Kualitas' : 'Cepat'} · ${h.detik || 0} dtk`;
  let blob = null;
  const shell = (src, extra) => `<div class="esr-cmp"><img class="up-out" id="esrImg" alt="Hasil Real-ESRGAN" src="${esc(src)}" referrerpolicy="no-referrer"></div>
    <div class="up-row"><button type="button" class="btn" id="esrDl">⬇ Unduh</button>${ESR.orgUrl ? '<button type="button" class="mini" id="esrOrg">Tahan: lihat gambar asli</button>' : ''}</div>
    <p class="hint">${esc(nama)} · ${esc(info)}</p><p class="hint">Link CDN Zass: <a href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.url)}</a> <button type="button" class="mini" id="esrCp">Salin</button></p>${extra || ''}`;
  const simpanBlob = bl => { const u = URL.createObjectURL(bl), a = document.createElement('a'); a.href = u; a.download = nama; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 15000); };
  const pasang = () => {
    const cp = $('#esrCp'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(h.url); cp.textContent = 'Tersalin ✓'; } catch (e) { prompt('Salin link:', h.url); } };
    const org = $('#esrOrg'), img = $('#esrImg'); if (org && img) { const back = () => { img.src = ESR.resUrl || h.url; }, show = () => { img.src = ESR.orgUrl; }; org.onpointerdown = show; org.onpointerup = org.onpointerleave = org.onpointercancel = back; }
    const dl = $('#esrDl'); if (dl) dl.onclick = async () => {
      const t0 = dl.textContent; dl.disabled = true; dl.textContent = 'Mengunduh…';
      try {
        if (!blob) blob = new Blob([await esrAmbil(h.url)], { type: esrMime[ext] || 'application/octet-stream' });
        simpanBlob(blob); dl.textContent = 'Terunduh ✓';
      } catch (e) { dl.textContent = t0; window.open(h.url, '_blank', 'noopener'); esrMsg('Unduhan langsung gagal (Owner: deploy ulang Edge Function esrgan-upload v221), link CDN dibuka di tab baru (tekan lama gambar > simpan).', true); }
      dl.disabled = false; setTimeout(() => { if (dl.textContent === 'Terunduh ✓') dl.textContent = t0; }, 4000);
    };
  };
  try {
    blob = new Blob([await esrAmbil(h.url)], { type: esrMime[ext] || 'application/octet-stream' });
    if (ESR.resUrl) URL.revokeObjectURL(ESR.resUrl); ESR.resUrl = URL.createObjectURL(blob);
    box.innerHTML = shell(ESR.resUrl, '<p id="esrSv" class="hint">Menyimpan ke riwayat…</p>'); pasang();
    const s = await rwSimpan('Real-ESRGAN', blob, ext, { info: `${sk}×, ${h.model === 'hd' ? 'HD' : 'Cepat'}, ${h.w}×${h.h}` }, kode);
    const sv = $('#esrSv'); if (sv) sv.textContent = s.pesan + ' Link CDN Zass di atas juga permanen.';
    rwRender($('#esrHist'), 'Real-ESRGAN');
  } catch (e) {
    box.innerHTML = shell(h.url, '<p class="hint">Browser memblokir pengambilan otomatis ke Riwayat. Tombol Unduh tetap dicoba langsung; kalau gagal, pakai link CDN.</p>'); pasang();
  }
}

/* ---------- panel Owner ---------- */
function esrOwnMsg(t, bad) { const el = $('#esrOwnMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; clearTimeout(ESR.msgT); if (t) ESR.msgT = setTimeout(() => { const e = $('#esrOwnMsg'); if (e) e.textContent = ''; }, 8000); }
function esrOwnInit() {
  const box = $('#esrOwn'); if (!box) return;
  box.innerHTML = '<details class="notice wa-card" id="esrOwnD"><summary><b>Pengaturan Real-ESRGAN (Owner)</b></summary><div id="esrOwnBody"><p class="hint">Memuat…</p></div></details>';
  $('#esrOwnD').addEventListener('toggle', () => { if ($('#esrOwnD').open) { ESR.ownTok++; esrOwnLoop(ESR.ownTok, ESR.tok); } else ESR.ownTok++; });
}
async function esrOwnLoop(my, page) {
  const d = $('#esrOwnD'); if (my !== ESR.ownTok || page !== ESR.tok || !esrAktif() || !d || !d.open || !isOwner()) return;
  await esrOwnPoll(page); setTimeout(() => esrOwnLoop(my, page), document.hidden ? 10000 : 3000);
}
async function esrOwnPoll(page) {
  try {
    const r = await rpc('esr_owner_info', {}); if (page !== ESR.tok) return;
    if (r && r.error) { const b = $('#esrOwnBody'); if (b && !ESR.ownBuilt) b.innerHTML = '<p class="err">' + esc(ESR_ERR[r.error] || r.error) + '</p>'; return; }
    ESR.own = r; if (!ESR.ownBuilt) esrOwnBuild(); esrOwnPaint();
  } catch (e) { if (!ESR.ownBuilt) { const b = $('#esrOwnBody'); if (b) b.innerHTML = '<p class="err">' + esc(esrNet(e)) + '</p>'; } else esrOwnMsg('Koneksi terputus, mencoba lagi…', true); }
}
// v225: tampilkan isi .env (dipakai tombol "Buat token bot" dan "Pasang token ini")
function esrEnvTampil(tok) {
  const u = window.APP_CONFIG || {}, e = $('#esrEnv'), cp = $('#esrEnvCp');
  const env = `SUPABASE_URL=${u.SUPABASE_URL}\nSUPABASE_KEY=${u.SUPABASE_ANON_KEY}\nESR_BOT_TOKEN=${tok}\nESR_THREADS=4`;
  e.hidden = false; e.textContent = env; cp.hidden = false;
  cp.onclick = async () => { try { await navigator.clipboard.writeText(env); cp.textContent = 'Tersalin ✓'; } catch (x) { const rg = document.createRange(); rg.selectNodeContents(e); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); cp.textContent = 'Blok teks dipilih, salin manual'; } };
}
function esrOwnBuild() {
  ESR.ownBuilt = true; const c = ESR.own.cfg;
  $('#esrOwnBody').innerHTML = `
  <div id="esrOwnSt"></div><p id="esrOwnMsg" class="hint" aria-live="polite"></p>
  <div id="esrOwPasang" class="notice" hidden><p><b>Bot meminta disambungkan</b> (kode <code id="esrOwKode"></code>). Cocokkan kode dengan log bot di panel ("kode ..."), lalu setujui. Setelah itu tidak perlu tempel token ke .env.</p><div class="row wa-row"><button type="button" class="btn" id="esrOwSetuju">Setujui bot ini</button></div></div>
  <h3 class="md-h3">Sambungkan server</h3>
  <p class="hint">1) Jalankan <code>esrgan-setup.sql</code> di Supabase. 2) Upload isi folder <code>esrgan-bot</code> ke server panel (lihat README.txt bagian v219). 3) Tekan tombol di bawah, lalu tekan <b>Salin isi .env</b> dan tempel ke file <code>.env</code> di panel (hanya tampil sekali). Membuat token baru memutus bot lama.</p>
  <div class="row wa-row"><button type="button" class="mini" id="esrOwTok">Buat token bot</button><button type="button" class="mini" id="esrEnvCp" hidden>Salin isi .env</button></div><pre id="esrEnv" class="md-log esr-env" hidden></pre>
  <p class="hint" id="esrOwFp"></p>
  <label class="fld">Token sendiri (opsional, 16 - 100 karakter: huruf, angka, _ atau -). Tempel token dari .env di sini lalu tekan Cek token untuk memastikan cocok dengan server<input id="esrOwTokIn" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
  <div class="row wa-row"><button type="button" class="mini" id="esrOwTokSet">Pasang token ini</button><button type="button" class="mini" id="esrOwTokCek">Cek token</button></div>
  <h3 class="md-h3">Batas &amp; jatah</h3>
  <label class="fld"><span><input type="checkbox" id="esrOwAktif"> Menu terbuka untuk pengguna biasa</span></label>
  <label class="fld">Jatah per akun per 24 jam (0 = tanpa batas)<input id="esrOwHar" type="number" min="0" max="500"></label>
  <label class="fld">Ukuran gambar maksimal (MB)<input id="esrOwMb" type="number" min="1" max="50"></label>
  <label class="fld">Piksel maksimal model Cepat (ribu piksel; 1000 = 1 megapiksel)<input id="esrOwKc" type="number" min="50" max="4000"></label>
  <label class="fld">Piksel maksimal model HD (ribu piksel; 250 ≈ 500×500)<input id="esrOwKh" type="number" min="25" max="2000"></label>
  <div class="row wa-row"><button type="button" class="btn" id="esrOwSave">Simpan</button></div>
  <h3 class="md-h3">Antrean terakhir</h3><div id="esrOwAnt"></div>
  <h3 class="md-h3">Log bot</h3><pre id="esrOwLog" class="md-log"></pre><div class="row wa-row"><button type="button" class="mini" id="esrOwLogClr">Hapus log</button></div>`;
  $('#esrOwAktif').checked = !!c.aktif; $('#esrOwHar').value = c.harian; $('#esrOwMb').value = c.maks_mb; $('#esrOwKc').value = c.maks_kpx_cepat; $('#esrOwKh').value = c.maks_kpx_hd;
  $('#esrOwTok').onclick = async () => {
    const b = $('#esrOwTok'); if (b.dataset.tok && !(await konfirm('Buat token baru? Bot yang sedang jalan akan terputus sampai token barunya dipasang.', { ya: 'Buat baru' }))) return;
    try {
      const r = await rpc('esr_owner_token', {}); if (r.error) return esrOwnMsg(ESR_ERR[r.error] || r.error, true);
      b.dataset.tok = '1'; esrEnvTampil(r.token);
      esrOwnMsg('Token dibuat. Tekan "Salin isi .env" sekarang, hanya tampil sekali. Jangan bagikan / screenshot token ini.');
    } catch (x) { esrOwnMsg(esrNet(x), true); }
  };
  $('#esrOwSetuju').onclick = async () => {
    try {
      const r = await rpc('esr_owner_setuju', {}); if (r.error) return esrOwnMsg(ESR_ERR[r.error] || r.error, true);
      esrOwnMsg('Bot disetujui (sidik jari ' + (r.fp || '?') + '). Bot tersambung dalam beberapa detik.'); esrOwnPoll(ESR.tok);
    } catch (x) { esrOwnMsg(esrNet(x), true); }
  };
  $('#esrOwTokSet').onclick = async () => {
    const v = $('#esrOwTokIn').value.replace(/\s+/g, '').replace(/^ESR_BOT_TOKEN=/, '');
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(v)) return esrOwnMsg(ESR_ERR.token_tidak_valid, true);
    if (!(await konfirm('Pasang token ini? Token lama langsung tidak berlaku dan bot harus memakai token ini di .env-nya.', { ya: 'Pasang' }))) return;
    try {
      const r = await rpc('esr_owner_token_set', { p_token: v }); if (r.error) return esrOwnMsg(ESR_ERR[r.error] || r.error, true);
      esrEnvTampil(v); esrOwnMsg('Token dipasang (sidik jari ' + (r.fp || '?') + '). Tempel isi .env di bawah ke panel lalu Stop dan Start bot.'); esrOwnPoll(ESR.tok);
    } catch (x) { esrOwnMsg(esrNet(x), true); }
  };
  $('#esrOwTokCek').onclick = async () => {
    const v = $('#esrOwTokIn').value.replace(/\s+/g, '').replace(/^ESR_BOT_TOKEN=/, ''); if (!v) return esrOwnMsg('Tempel token dulu.', true);
    try {
      const r = await rpc('esr_owner_token_cek', { p_token: v }); if (r.error) return esrOwnMsg(ESR_ERR[r.error] || r.error, true);
      esrOwnMsg(r.cocok ? '✓ Token COCOK dengan yang ada di server (sidik jari ' + r.fp + ').' : '✗ Token TIDAK cocok dengan server (sidik jari token ini ' + r.fp + '). Buat / pasang token lagi, lalu salin ulang ke .env.', !r.cocok);
    } catch (x) { esrOwnMsg(esrNet(x), true); }
  };
  $('#esrOwSave').onclick = async () => {
    try {
      const r = await rpc('esr_owner_cfg', { p_aktif: $('#esrOwAktif').checked, p_harian: +$('#esrOwHar').value, p_mb: +$('#esrOwMb').value, p_kpx_cepat: +$('#esrOwKc').value, p_kpx_hd: +$('#esrOwKh').value });
      if (r && r.error) return esrOwnMsg(ESR_ERR[r.error] || r.error, true);
      esrOwnMsg('Disimpan. Bot memakainya dalam beberapa detik.'); esrOwnPoll(ESR.tok);
    } catch (e) { esrOwnMsg(esrNet(e), true); }
  };
  $('#esrOwLogClr').onclick = async () => { try { await rpc('esr_owner_log_hapus', {}); esrOwnPoll(ESR.tok); } catch (e) { esrOwnMsg(esrNet(e), true); } };
}
function esrOwnPaint() {
  const i = ESR.own; if (!i || !ESR.ownBuilt) return;
  const hidup = i.hb_umur != null && i.hb_umur < 45, sp = i.spek || {};
  const st = !i.token_set ? 'Token belum dibuat' : hidup ? 'Bot online' : i.hb_umur == null ? 'Bot belum pernah tersambung' : `Bot offline (terakhir ${i.hb_umur} dtk lalu)`;
  const info = [i.versi, 'model: ' + ((i.model || []).join(', ') || '-'), sp.cpu_inti ? `CPU ${sp.cpu_inti} inti, ${sp.thread} thread` : '', sp.ram_total_mb ? `RAM bebas ${sp.ram_bebas_mb}/${sp.ram_total_mb} MB` : '', sp.disk_bebas_mb != null ? `disk bebas ${sp.disk_bebas_mb} MB` : '', `sukses ${i.ok} · gagal ${i.gagal}`].filter(Boolean).join(' · ');
  const ps = $('#esrOwPasang'); if (ps) { ps.hidden = !i.pasang_kode; const k = $('#esrOwKode'); if (k) k.textContent = i.pasang_kode || ''; }
  const fp = $('#esrOwFp'); if (fp) fp.textContent = i.token_fp ? 'Sidik jari token di server: ' + i.token_fp + '. Bot menampilkan sidik jari yang sama di log panel kalau token di .env benar.' : '';
  $('#esrOwnSt').innerHTML = `<div class="wa-badge ${hidup ? 'wa-ok' : ''}"><i></i><b>${esc(st)}</b></div><p class="hint">${esc(info)}</p>`;
  $('#esrOwAnt').innerHTML = i.antri.length ? i.antri.map(a => `<div class="md-ar"><b>#${a.id}</b> <span class="rw-b ${a.status === 'selesai' ? 'c' : 'b'}">${esc(a.status)}</span> <small>${esc(a.akun)} · ${esc((a.opsi || {}).model || '')} ${esc((a.opsi || {}).skala || '')}× ${a.status === 'jalan' ? Math.round(a.persen) + '%' : ''}${a.pesan && a.status !== 'selesai' ? ' · ' + esc(a.pesan) : ''}</small></div>`).join('') : '<p class="hint">Belum ada.</p>';
  const log = $('#esrOwLog'), near = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.textContent = i.log.map(x => `${esrJam(x.waktu)} [${x.l}] ${x.t}`).join('\n') || 'Belum ada log.';
  if (near) log.scrollTop = log.scrollHeight;
}
