/* MOCHIHD-VIDEO (v248): halaman #mochihd, memperbesar & mempertajam VIDEO (maks 60 detik) 2× / 4×. Pekerjaan dijalankan bot di PANEL PTERODACTYL KEDUA (folder vhd-bot/; 4 vCPU / 8 GB / 20 GB), tersambung lewat Supabase (vhd-setup.sql).
   - Pengguna (akun Chat atau Owner): pilih video > mesin (Cepat = ffmpeg, AI = Real-ESRGAN, lambat) > skala (2× / 4×) > HD-kan. Video diunggah ke CDN Zass (cdn.zass.in) dulu: langsung dari browser (ada progres), kalau diblokir CORS lewat Edge Function vhd-upload.
   - Proses bisa 20+ menit. Pekerjaan berjalan di server: tab boleh ditutup, buka menu ini lagi dan pemantauan dilanjutkan (job terakhir diingat di perangkat ini).
   - Hasil diunggah bot ke CDN Zass: pemutar + link permanen + tombol Unduh. 10 hasil terakhir diingat di perangkat ini.
   - Owner (halaman yang sama): token bot, setujui bot, jatah harian, durasi / ukuran / piksel maksimal, antrean, log.
   Memakai: app, esc, $, rpc, isOwner, tokenNow, chat, needLogin (app.js / saldo.js), kabar, konfirm (dialog.js), getToken (app.js), mdFetchCdn (mochidown.js). */
'use strict';

const VHD = { tok: 0, st: null, file: null, w: 0, h: 0, dur: 0, busy: false, cancel: false, jobId: 0, opt: { engine: 'cepat', skala: '2' }, vidUrl: '', own: null, ownBuilt: false, ownTok: 0, msgT: 0 };
const VHD_ERR = {
  belum_masuk: 'Masuk dulu dengan akun Chat untuk memakai MochiHD-Video.', ditutup: 'MochiHD-Video sedang ditutup oleh Owner.', bot_mati: 'Server bot sedang offline. Coba lagi nanti.',
  opsi_tidak_valid: 'Pilihan tidak valid atau ukuran / durasi video tidak terbaca.', model_belum_siap: 'Mesin itu belum siap di server (bot masih menyiapkan). Coba mesin lain atau tunggu sebentar.',
  link_tidak_valid: 'Link video tidak valid.', link_tidak_aman: 'Link video tidak diizinkan.', masih_ada_proses: 'Kamu masih punya proses berjalan. Tunggu selesai atau batalkan dulu.',
  antrean_penuh: 'Antrean penuh, coba lagi sebentar.', bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', tidak_ada_permintaan: 'Belum ada permintaan dari bot (atau sudah lewat 2 menit). Tunggu bot meminta lagi, lalu coba lagi.',
  harian_tidak_valid: 'Jatah harian harus 0 - 100 (0 = tanpa batas).', detik_tidak_valid: 'Durasi maksimal harus 5 - 300 detik.', mb_tidak_valid: 'Ukuran maksimal harus 1 - 500 MB.',
  out_tidak_valid: 'Piksel hasil maksimal harus 100 - 8300 (ribu piksel).', kpx_ai_tidak_valid: 'Piksel AI harus 20 - 1000 (ribu piksel).', fps_tidak_valid: 'FPS AI harus 5 - 60.',
  tidak_ada: 'Pekerjaan tidak ditemukan.', token_tidak_valid: 'Token harus 16 - 100 karakter: huruf, angka, _ atau - (tanpa spasi).'
};
const vhdErr = r => r.error === 'batas_harian' ? `Jatah ${r.harian} video per 24 jam sudah habis. Coba lagi sekitar ${r.ulang_menit} menit lagi.`
  : r.error === 'diblokir' ? `Akunmu diblokir sementara. Sisa sekitar ${r.sisa} menit.`
  : r.error === 'terlalu_panjang' ? `Video terlalu panjang (maks ${r.batas} detik). Potong dulu.` : (VHD_ERR[r.error] || ('Gagal: ' + r.error));
const vhdNet = e => { const t = String((e && e.message) || e); return /vhd_|PGRST202|Could not find the function|404/.test(t) ? 'Fungsi database belum ada. Jalankan vhd-setup.sql di Supabase (SQL Editor).' : 'Koneksi bermasalah: ' + t.slice(0, 120); };
const vhdWait = ms => new Promise(r => setTimeout(r, ms));
const vhdMB = n => n >= 1048576 ? (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const vhdLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };
const vhdAktif = () => location.hash === '#mochihd';
const vhdJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };
const vhdDur = s => { s = Math.max(0, Math.round(s)); return s >= 3600 ? Math.floor(s / 3600) + ' j ' + Math.floor(s % 3600 / 60) + ' mnt' : s >= 60 ? Math.floor(s / 60) + ' mnt ' + (s % 60) + ' dtk' : s + ' dtk'; };
const vhdRiw = () => { try { const a = JSON.parse(vhdLS('vhd:riw') || '[]'); return Array.isArray(a) ? a.filter(x => x && /^https:\/\//.test(x.url)).slice(0, 10) : []; } catch (e) { return []; } };
const vhdRiwTambah = h => { const a = vhdRiw().filter(x => x.url !== h.url); a.unshift({ url: h.url, nama: h.nama, w: h.w, h: h.h, w0: h.w0, h0: h.h0, t: Date.now() }); vhdLS('vhd:riw', JSON.stringify(a.slice(0, 10))); };

function vhdMsg(t, bad) { const el = $('#vhdMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; }

function viewMochiHD() {
  document.title = 'MochiHD-Video – MochiLyn';
  VHD.tok++; VHD.st = null; VHD.file = null; VHD.w = VHD.h = VHD.dur = 0; VHD.busy = false; VHD.cancel = true; VHD.own = null; VHD.ownBuilt = false;
  if (VHD.vidUrl) { URL.revokeObjectURL(VHD.vidUrl); VHD.vidUrl = ''; }
  const sv = (k, ok, d) => { const v = vhdLS('vhd:' + k); return ok.includes(v) ? v : d; };
  VHD.opt = { engine: sv('engine', ['cepat', 'ai'], 'cepat'), skala: sv('skala', ['2', '4'], '2') };
  const seg = (id, arr, cur) => `<div class="up-seg" id="${id}">${arr.map(([v, t]) => `<button type="button" class="mini${String(v) === String(cur) ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}</div>`;
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>MochiHD-Video</h1>
  <p class="hint">Perbesar &amp; pertajam <b>video</b> (maks 60 detik) jadi lebih HD. Dikerjakan di server MochiLyn, bukan di HP kamu, jadi <b>bisa menunggu 20 menit lebih</b>: tab boleh ditutup, buka menu ini lagi nanti. Hasil punya link CDN Zass. Perlu masuk akun Chat.</p>
  <section class="notice up-box">
    <div id="vhdSt" class="wa-badge"><i></i><span>Memeriksa server…</span></div><p class="hint" id="vhdStInfo"></p>
    <label class="fld">Pilih video<input type="file" id="vhdFile" accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/*"></label>
    <video id="vhdPrev" class="vhd-vid" controls playsinline preload="metadata" hidden></video>
    <div id="vhdInfo" class="hint"></div>
    <div class="up-grp"><b>Mesin</b>${seg('vhdEng', [['cepat', 'Cepat (ffmpeg)'], ['ai', 'AI Real-ESRGAN (sangat lambat)']], VHD.opt.engine)}</div>
    <p class="hint" id="vhdEngInfo"></p>
    <div class="up-grp"><b>Perbesar</b>${seg('vhdSkala', [['2', '2×'], ['4', '4×']], VHD.opt.skala)}</div>
    <div class="up-row"><button type="button" class="btn" id="vhdGo" disabled>▶ HD-kan video</button><button type="button" class="mini" id="vhdStop" hidden>■ Batalkan</button></div>
    <progress id="vhdPg" class="esr-pg" max="100" value="0" hidden></progress>
    <p id="vhdMsg" class="hint" aria-live="polite"></p>
    <div id="vhdRes"></div>
  </section>
  <section class="notice up-box"><h2>Hasil terakhir</h2><div id="vhdHist"></div></section>
  <div id="vhdOwn"></div>`;
  const segOn = (id, key) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => {
    if (VHD.busy) return; VHD.opt[key] = b.dataset.v; vhdLS('vhd:' + key, b.dataset.v);
    document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); vhdCekFile();
  });
  segOn('vhdEng', 'engine'); segOn('vhdSkala', 'skala');
  $('#vhdFile').onchange = e => vhdPick(e.target.files && e.target.files[0]);
  $('#vhdGo').onclick = () => vhdStart();
  $('#vhdStop').onclick = () => vhdBatal();
  vhdRiwTampil();
  if (isOwner()) vhdOwnInit();
  vhdStLoop(VHD.tok);
  const my = VHD.tok, j = +vhdLS('vhd:job') || 0;
  if (j && (isOwner() || chat)) { VHD.busy = true; VHD.cancel = false; vhdBusyUi(true); vhdIkuti(j, my).finally(() => { if (my === VHD.tok) { VHD.busy = false; vhdBusyUi(false); } }); }
}

/* ---------- status server ---------- */
async function vhdStLoop(my) {
  if (my !== VHD.tok || !vhdAktif()) return;
  try { VHD.st = await rpc('vhd_status', { p_token: tokenNow() }); if (my === VHD.tok) { vhdPaintSt(); vhdCekFile(); } }
  catch (e) { const el = $('#vhdSt'); if (el && my === VHD.tok) { el.className = 'wa-badge'; el.innerHTML = '<i></i><span>' + esc(vhdNet(e)) + '</span>'; } }
  setTimeout(() => vhdStLoop(my), document.hidden ? 30000 : 12000);
}
function vhdPaintSt() {
  const s = VHD.st, el = $('#vhdSt'); if (!s || !el) return;
  let cls = '', t;
  if (!s.siap) t = 'MochiHD-Video belum disambungkan ke server (Owner: sambungkan bot di Pengaturan Owner).';
  else if (!s.aktif && !s.owner) t = 'MochiHD-Video sedang ditutup oleh Owner.';
  else if (!s.bot_online) t = 'Server bot offline. Coba lagi nanti.';
  else if (!(s.model || []).length) { cls = 'wa-wait'; t = 'Bot online, mesin masih disiapkan di server. Tunggu sebentar.'; }
  else { cls = 'wa-ok'; t = 'Server online'; }
  el.className = 'wa-badge ' + cls; el.innerHTML = '<i></i><span>' + esc(t) + '</span>';
  const bits = [];
  if (s.siap && s.bot_online) {
    bits.push('Mesin siap: ' + ((s.model || []).map(m => m === 'ai' ? 'AI' : 'Cepat').join(', ') || 'belum ada'));
    if (s.antrean) bits.push('antrean: ' + s.antrean);
    if (!s.owner && s.harian > 0) bits.push(`jatahmu: ${s.terpakai}/${s.harian} per 24 jam`);
    bits.push(`maks ${s.maks_detik} detik`, `${s.maks_mb} MB`, `hasil ≤ ${Math.round(s.maks_out_kpx / 1000 * 10) / 10} MP/frame`);
  }
  const inf = $('#vhdStInfo'); if (inf) inf.textContent = bits.join(' · ');
  const ei = $('#vhdEngInfo'); if (ei) ei.textContent = VHD.opt.engine === 'ai'
    ? `AI diproses frame demi frame di CPU: hanya untuk video kecil (≤ ± ${s.maks_kpx_ai} ribu piksel, kira-kira 426×240; yang lebih besar diperkecil dulu) dan maks ${s.ai_fps} fps. Kalau terlalu berat, bot otomatis pindah ke mesin Cepat.`
    : 'Cepat: pembesaran Lanczos + pengurangan noise + penajaman (ffmpeg). Hasil lebih tajam & bersih, selesai dalam beberapa menit.';
}

/* ---------- pilih & cek video ---------- */
function vhdPick(f) {
  VHD.file = null; VHD.w = VHD.h = VHD.dur = 0;
  if (VHD.vidUrl) { URL.revokeObjectURL(VHD.vidUrl); VHD.vidUrl = ''; }
  const info = $('#vhdInfo'), pv = $('#vhdPrev'); pv.hidden = true; pv.removeAttribute('src');
  if (!f) { if (info) info.textContent = ''; return vhdCekFile(); }
  if (!/^video\//.test(f.type) && !/\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name)) { info.textContent = '❌ Pilih file video (MP4, MOV, WebM, MKV).'; return vhdCekFile(); }
  info.textContent = 'Membaca video…';
  VHD.vidUrl = URL.createObjectURL(f);
  const my = VHD.tok;
  pv.onloadedmetadata = () => {
    if (my !== VHD.tok) return;
    const d = pv.duration, w = pv.videoWidth, h = pv.videoHeight;
    if (!isFinite(d) || !w || !h) { info.textContent = '❌ Durasi / ukuran video tidak terbaca di browser ini. Coba video MP4 (H.264).'; return vhdCekFile(); }
    VHD.file = f; VHD.dur = d; VHD.w = w; VHD.h = h; pv.hidden = false; vhdCekFile();
  };
  pv.onerror = () => { if (my === VHD.tok) { info.textContent = '❌ Video tidak bisa dibaca di browser ini (format / codec tidak didukung). Coba video MP4 (H.264).'; vhdCekFile(); } };
  pv.src = VHD.vidUrl;
}
function vhdAiDim() {   // perkiraan ukuran frame yang diproses AI (diperkecil kalau melebihi batas)
  const s = VHD.st; if (!s || !VHD.w) return null; const mx = s.maks_kpx_ai * 1000, a = VHD.w * VHD.h; if (a <= mx) return [VHD.w, VHD.h];
  const k = Math.sqrt(mx / a); return [Math.max(2, Math.round(VHD.w * k / 2) * 2), Math.max(2, Math.round(VHD.h * k / 2) * 2)];
}
function vhdOutDim() {   // perkiraan ukuran hasil: skala dibatasi piksel maksimal server
  const s = VHD.st, sk = +VHD.opt.skala; if (!s || !VHD.w) return [VHD.w * sk, VHD.h * sk];
  const mx = s.maks_out_kpx * 1000, a = VHD.w * VHD.h * sk * sk, k = a > mx ? Math.sqrt(mx / a) : 1;
  return [Math.max(2, Math.floor(VHD.w * sk * k / 2) * 2), Math.max(2, Math.floor(VHD.h * sk * k / 2) * 2)];
}
function vhdCekFile() {
  const info = $('#vhdInfo'), go = $('#vhdGo'); if (!info || !go) return;
  const f = VHD.file, s = VHD.st; let ok = !!f, t = '';
  if (f) {
    const [ow, oh] = vhdOutDim(); t = `${VHD.w}×${VHD.h}px · ${vhdDur(VHD.dur)} · ${vhdMB(f.size)} → hasil ± ${ow}×${oh}px`;
    if (VHD.opt.engine === 'ai') { const a = vhdAiDim(); if (a && (a[0] !== VHD.w)) t += ` · AI memproses di ${a[0]}×${a[1]}`; }
    if (s) {
      if (f.size > s.maks_mb * 1048576) { ok = false; t = `❌ Ukuran ${vhdMB(f.size)} melebihi batas ${s.maks_mb} MB.`; }
      else if (!s.owner && VHD.dur > s.maks_detik + 0.5) { ok = false; t = `❌ Durasi ${vhdDur(VHD.dur)} melebihi batas ${s.maks_detik} detik. Potong dulu videonya.`; }
      else if ((s.model || []).length && !s.model.includes(VHD.opt.engine)) { ok = false; t += ' · ⚠ mesin ini belum siap di server'; }
    }
  }
  info.textContent = t;
  go.disabled = VHD.busy || !ok || !s || !s.siap || !s.bot_online || (!s.aktif && !s.owner);
}
function vhdBusyUi(b) {
  const go = $('#vhdGo'), st = $('#vhdStop'), pg = $('#vhdPg'); if (go) go.disabled = b || go.disabled;
  if (st) st.hidden = !b; if (pg) pg.hidden = !b;
  document.querySelectorAll('#vhdEng button,#vhdSkala button,#vhdFile').forEach(x => { x.disabled = !!b; });
  if (!b) vhdCekFile();
}

/* ---------- unggah video masuk ke CDN Zass (dengan progres) ---------- */
const VHD_ZASS = 'https://cdn.zass.in';
const vhdUpErr = m => { const e = new Error(m); e.userMsg = m; return e; };
const VHD_UP_ERR = { file_terlalu_besar: 'Video terlalu besar untuk jalur cadangan (maks 50 MB). Kecilkan video atau coba lagi nanti.', bukan_video: 'Hanya file video.', file_kosong: 'File kosong.', belum_masuk: 'Sesi habis. Masuk lagi ke akun Chat.', diblokir: 'Akunmu diblokir sementara.', database_gagal: 'Database tidak bisa dihubungi.' };
function vhdXhr(url, fd, headers, onP, my) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open('POST', url); x.responseType = 'text'; x.timeout = 30 * 60000;
    Object.keys(headers || {}).forEach(k => x.setRequestHeader(k, headers[k]));
    x.upload.onprogress = e => { if (e.lengthComputable && my === VHD.tok) onP(e.loaded / e.total); };
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch (e) { /* bukan JSON */ } ok({ status: x.status, json: j, text: x.responseText }); };
    x.onerror = () => no(new Error('jaringan')); x.ontimeout = () => no(new Error('waktu habis')); x.onabort = () => no(new Error('dibatalkan'));
    VHD.xhr = x; x.send(fd);
  });
}
async function vhdUpload(blob, nama, my) {
  if (!isOwner() && !chat) { needLogin('Masuk atau daftar dulu untuk memakai MochiHD-Video.'); throw vhdUpErr('Belum masuk akun Chat.'); }
  const onP = p => vhdMsg(`Mengunggah video ke CDN Zass… ${Math.round(p * 100)}%`); const pg = $('#vhdPg');
  const onP2 = p => { onP(p); if (pg) pg.value = p * 100; };
  // 1) langsung dari browser ke CDN Zass (jalan kalau CDN mengizinkan CORS)
  try {
    const fd = new FormData(); fd.append('file', blob, nama);
    const r = await vhdXhr(VHD_ZASS + '/upload', fd, null, onP2, my), j = r.json;
    if (j && j.success !== false && typeof j.url === 'string' && /^https:\/\/\S{6,300}$/.test(j.url)) return j.url;
  } catch (e) { if (VHD.cancel || my !== VHD.tok) throw vhdUpErr('Dibatalkan.'); /* kemungkinan CORS: pakai Edge Function */ }
  if (VHD.cancel || my !== VHD.tok) throw vhdUpErr('Dibatalkan.');
  // 2) cadangan: lewat Edge Function vhd-upload (server yang meneruskan ke CDN Zass; maks 50 MB)
  if (blob.size > 50 * 1048576) throw vhdUpErr('CDN Zass menolak unggahan langsung dari browser (CORS) dan video lebih dari 50 MB tidak bisa lewat jalur cadangan. Kecilkan video.');
  const fd = new FormData(); fd.append('file', blob, nama); fd.append('token', tokenNow() || '');
  const h = { apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  let r; try { r = await vhdXhr((cfg.SUPABASE_URL || '') + '/functions/v1/vhd-upload', fd, h, onP2, my); } catch (e) { throw vhdUpErr('Tidak bisa terhubung ke CDN Zass maupun server. Cek koneksi.'); }
  if (r.status === 404) throw vhdUpErr('CDN Zass menolak unggahan dari browser (CORS). Owner: pasang Edge Function "vhd-upload" (README.txt bagian v248).');
  if (r.status === 401 || r.status === 403) throw vhdUpErr('Edge Function vhd-upload menolak (JWT). Matikan "Enforce JWT Verification" di fungsi itu.');
  const j = r.json; if (!j) throw vhdUpErr('Balasan server tidak terbaca.');
  if (j.url) return j.url;
  throw vhdUpErr(j.error === 'zass_gagal' ? 'CDN Zass menolak video: ' + (j.detail || '') : (VHD_UP_ERR[j.error] || ('Unggah gagal: ' + (j.detail || j.error))));
}

/* ---------- kirim & pantau ---------- */
async function vhdStart() {
  if (!isOwner() && !chat) return needLogin('Masuk atau daftar dulu untuk memakai MochiHD-Video.');
  if (VHD.busy || !VHD.file) return; const my = VHD.tok, f = VHD.file, o = { ...VHD.opt };
  VHD.busy = true; VHD.cancel = false; vhdBusyUi(true); $('#vhdRes').innerHTML = ''; const pg = $('#vhdPg'); pg.value = 0;
  try {
    vhdMsg('Mengunggah video ke CDN Zass…');
    const ext = /webm/.test(f.type) ? 'webm' : /quicktime/.test(f.type) ? 'mov' : /matroska/.test(f.type) ? 'mkv' : 'mp4';
    const url = await vhdUpload(f, `vhd-${Date.now()}.${ext}`, my);
    if (my !== VHD.tok) return; if (VHD.cancel) { vhdMsg('Dibatalkan.'); return; }
    vhdMsg('Mengirim ke server…'); pg.value = 0;
    const r = await rpc('vhd_kirim', { p_token: tokenNow(), p_url: url, p_opsi: { engine: o.engine, skala: +o.skala, w: VHD.w, h: VHD.h, detik: Math.round(VHD.dur * 100) / 100 } });
    if (r.error) { vhdMsg(vhdErr(r), true); return; }
    vhdLS('vhd:job', String(r.id)); await vhdIkuti(r.id, my);
  } catch (e) { if (my === VHD.tok) vhdMsg((e && e.userMsg) || vhdNet(e), true); }
  finally { if (my === VHD.tok) { VHD.busy = false; vhdBusyUi(false); } }
}
async function vhdBatal() {
  VHD.cancel = true; try { if (VHD.xhr) VHD.xhr.abort(); } catch (e) { /* abaikan */ }
  const id = +vhdLS('vhd:job') || VHD.jobId;
  if (id) { try { await rpc('vhd_batal', { p_token: tokenNow(), p_id: id }); } catch (e) { /* abaikan */ } }
  vhdMsg('Membatalkan…');
}
async function vhdIkuti(id, my) {
  VHD.jobId = id; let gagalBeruntun = 0;
  for (;;) {
    if (my !== VHD.tok || !vhdAktif()) return;
    let r;
    try { r = await rpc('vhd_cek', { p_token: tokenNow(), p_id: id }); gagalBeruntun = 0; }
    catch (e) { if (++gagalBeruntun > 20) { vhdMsg(vhdNet(e), true); return; } await vhdWait(4000); continue; }
    if (my !== VHD.tok) return;
    if (r.error) { vhdLS('vhd:job', null); if (r.error !== 'tidak_ada') vhdMsg(vhdErr(r), true); return; }
    const pg = $('#vhdPg'); if (pg) pg.value = r.persen || 0;
    if (r.status === 'baru') vhdMsg(r.bot_online ? `Menunggu giliran… antrean ke-${r.posisi || 1}. Video lain mungkin sedang diproses (bisa belasan menit).` : 'Menunggu server bot menyala…');
    else if (r.status === 'jalan') vhdMsg(`${r.pesan || 'Memproses…'} (${Math.round(r.persen || 0)}%) · sudah berjalan ${vhdDur(r.mulai_detik || 0)}. Boleh tutup tab, buka menu ini lagi nanti.`);
    else {
      vhdLS('vhd:job', null);
      if (r.status === 'selesai' && r.hasil) { vhdMsg('Selesai ✓'); vhdHasil(r.hasil); }
      else if (r.status === 'batal') vhdMsg('Dibatalkan.');
      else vhdMsg('❌ ' + (r.pesan || 'Gagal memproses video.'), true);
      return;
    }
    await vhdWait(r.status === 'baru' ? 4000 : 3000);
  }
}

/* ---------- hasil ---------- */
function vhdHasilHtml(h) {
  const info = `${h.w0}×${h.h0} → ${h.w}×${h.h}px · ${vhdMB(h.ukuran || 0)} · ${h.engine === 'ai' ? 'AI Real-ESRGAN' : 'Cepat'} · ${h.fps ? Math.round(h.fps * 100) / 100 + ' fps · ' : ''}${vhdDur(h.detik || 0)} proses`;
  return `<video class="vhd-vid" controls playsinline preload="metadata" src="${esc(h.url)}"></video>
    <div class="up-row"><button type="button" class="btn" data-dl>⬇ Unduh</button><a class="mini" href="${esc(h.url)}" target="_blank" rel="noopener">Buka di tab baru</a></div>
    <p class="hint">${esc(h.nama || '')} · ${esc(info)}</p>${h.catatan ? '<p class="hint">ℹ ' + esc(h.catatan) + '</p>' : ''}<p class="hint">Link CDN Zass: <a href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.url)}</a> <button type="button" class="mini" data-cp>Salin</button></p>`;
}
function vhdPasang(box, h) {
  const cp = box.querySelector('[data-cp]'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(h.url); cp.textContent = 'Tersalin ✓'; } catch (e) { prompt('Salin link:', h.url); } };
  const dl = box.querySelector('[data-dl]'); if (dl) dl.onclick = async () => {
    const t0 = dl.textContent; dl.disabled = true; dl.textContent = 'Mengunduh…';
    try {
      const bl = await (await mdFetchCdn(h.url)).blob(), u = URL.createObjectURL(new Blob([bl], { type: 'video/mp4' })), a = document.createElement('a');
      a.href = u; a.download = h.nama || 'MochiLyn-HD.mp4'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); dl.textContent = 'Terunduh ✓';
    } catch (e) { dl.textContent = t0; window.open(h.url, '_blank', 'noopener'); vhdMsg('Unduhan langsung gagal, link CDN dibuka di tab baru (tekan lama video > simpan).', true); }
    dl.disabled = false; setTimeout(() => { if (dl.textContent === 'Terunduh ✓') dl.textContent = t0; }, 4000);
  };
}
function vhdHasil(h) {
  const box = $('#vhdRes'); if (!box || !h || !/^https:\/\//.test(h.url || '')) return;
  box.innerHTML = vhdHasilHtml(h); vhdPasang(box, h); vhdRiwTambah(h); vhdRiwTampil();
}
function vhdRiwTampil() {
  const el = $('#vhdHist'); if (!el) return; const a = vhdRiw();
  if (!a.length) { el.innerHTML = '<p class="hint">Belum ada. Hasil video HD-mu muncul di sini (diingat di perangkat ini; linknya permanen di CDN Zass).</p>'; return; }
  el.innerHTML = a.map((x, i) => `<div class="md-ar" data-i="${i}"><b>${esc(x.nama || 'video')}</b> <small>${x.w0 ? esc(x.w0 + '×' + x.h0 + ' → ') : ''}${esc(x.w + '×' + x.h)}px · ${esc(new Date(x.t).toLocaleString('id-ID'))}</small>
    <div class="up-row"><a class="mini" href="${esc(x.url)}" target="_blank" rel="noopener">Buka</a><button type="button" class="mini" data-cp="${i}">Salin link</button><button type="button" class="mini" data-rm="${i}">Hapus</button></div></div>`).join('');
  el.querySelectorAll('[data-cp]').forEach(b => b.onclick = async () => { const x = a[+b.dataset.cp]; try { await navigator.clipboard.writeText(x.url); b.textContent = 'Tersalin ✓'; } catch (e) { prompt('Salin link:', x.url); } });
  el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { a.splice(+b.dataset.rm, 1); vhdLS('vhd:riw', JSON.stringify(a)); vhdRiwTampil(); });
}

/* ---------- panel Owner ---------- */
function vhdOwnMsg(t, bad) { const el = $('#vhdOwnMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; clearTimeout(VHD.msgT); if (t) VHD.msgT = setTimeout(() => { const e = $('#vhdOwnMsg'); if (e) e.textContent = ''; }, 8000); }
function vhdOwnInit() {
  const box = $('#vhdOwn'); if (!box) return;
  box.innerHTML = '<details class="notice wa-card" id="vhdOwnD"><summary><b>Pengaturan MochiHD-Video (Owner)</b></summary><div id="vhdOwnBody"><p class="hint">Memuat…</p></div></details>';
  $('#vhdOwnD').addEventListener('toggle', () => { if ($('#vhdOwnD').open) { VHD.ownTok++; vhdOwnLoop(VHD.ownTok, VHD.tok); } else VHD.ownTok++; });
}
async function vhdOwnLoop(my, page) {
  const d = $('#vhdOwnD'); if (my !== VHD.ownTok || page !== VHD.tok || !vhdAktif() || !d || !d.open || !isOwner()) return;
  await vhdOwnPoll(page); setTimeout(() => vhdOwnLoop(my, page), document.hidden ? 10000 : 3000);
}
async function vhdOwnPoll(page) {
  try {
    const r = await rpc('vhd_owner_info', {}); if (page !== VHD.tok) return;
    if (r && r.error) { const b = $('#vhdOwnBody'); if (b && !VHD.ownBuilt) b.innerHTML = '<p class="err">' + esc(VHD_ERR[r.error] || r.error) + '</p>'; return; }
    VHD.own = r; if (!VHD.ownBuilt) vhdOwnBuild(); vhdOwnPaint();
  } catch (e) { if (!VHD.ownBuilt) { const b = $('#vhdOwnBody'); if (b) b.innerHTML = '<p class="err">' + esc(vhdNet(e)) + '</p>'; } else vhdOwnMsg('Koneksi terputus, mencoba lagi…', true); }
}
function vhdEnvTampil(tok) {
  const u = window.APP_CONFIG || {}, e = $('#vhdEnv'), cp = $('#vhdEnvCp');
  const env = `SUPABASE_URL=${u.SUPABASE_URL}\nSUPABASE_KEY=${u.SUPABASE_ANON_KEY}\nVHD_BOT_TOKEN=${tok}\nVHD_THREADS=4`;
  e.hidden = false; e.textContent = env; cp.hidden = false;
  cp.onclick = async () => { try { await navigator.clipboard.writeText(env); cp.textContent = 'Tersalin ✓'; } catch (x) { const rg = document.createRange(); rg.selectNodeContents(e); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); cp.textContent = 'Blok teks dipilih, salin manual'; } };
}
function vhdOwnBuild() {
  VHD.ownBuilt = true; const c = VHD.own.cfg;
  $('#vhdOwnBody').innerHTML = `
  <div id="vhdOwnSt"></div><p id="vhdOwnMsg" class="hint" aria-live="polite"></p>
  <div id="vhdOwPasang" class="notice" hidden><p><b>Bot meminta disambungkan</b> (kode <code id="vhdOwKode"></code>). Cocokkan kode dengan log bot di panel ("kode ..."), lalu setujui. Setelah itu tidak perlu tempel token ke .env.</p><div class="row wa-row"><button type="button" class="btn" id="vhdOwSetuju">Setujui bot ini</button></div></div>
  <h3 class="md-h3">Sambungkan server (panel Pterodactyl kedua)</h3>
  <p class="hint">1) Jalankan <code>vhd-setup.sql</code> di Supabase. 2) Upload isi folder <code>vhd-bot</code> ke panel kedua (lihat README.txt bagian v248; startup file <code>index.js</code>, Node 20+). 3) Cara termudah: Start bot tanpa token, lalu tekan <b>Setujui bot ini</b> saat muncul. Atau tekan tombol di bawah lalu <b>Salin isi .env</b> dan tempel ke <code>.env</code> panel (hanya tampil sekali). Membuat token baru memutus bot lama.</p>
  <div class="row wa-row"><button type="button" class="mini" id="vhdOwTok">Buat token bot</button><button type="button" class="mini" id="vhdEnvCp" hidden>Salin isi .env</button></div><pre id="vhdEnv" class="md-log esr-env" hidden></pre>
  <p class="hint" id="vhdOwFp"></p>
  <label class="fld">Token sendiri (opsional, 16 - 100 karakter: huruf, angka, _ atau -)<input id="vhdOwTokIn" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
  <div class="row wa-row"><button type="button" class="mini" id="vhdOwTokSet">Pasang token ini</button><button type="button" class="mini" id="vhdOwTokCek">Cek token</button></div>
  <h3 class="md-h3">Batas &amp; jatah</h3>
  <label class="fld"><span><input type="checkbox" id="vhdOwAktif"> Menu terbuka untuk pengguna biasa</span></label>
  <label class="fld">Jatah per akun per 24 jam (0 = tanpa batas)<input id="vhdOwHar" type="number" min="0" max="100"></label>
  <label class="fld">Durasi video maksimal (detik, non-Owner)<input id="vhdOwDtk" type="number" min="5" max="300"></label>
  <label class="fld">Ukuran video maksimal (MB)<input id="vhdOwMb" type="number" min="1" max="500"></label>
  <label class="fld">Piksel hasil maksimal per frame (ribu piksel; 2100 = 1080p)<input id="vhdOwOut" type="number" min="100" max="8300"></label>
  <label class="fld">Piksel video masuk maksimal untuk AI (ribu piksel; 100 ≈ 426×240)<input id="vhdOwKai" type="number" min="20" max="1000"></label>
  <label class="fld">FPS maksimal untuk AI<input id="vhdOwFps" type="number" min="5" max="60"></label>
  <div class="row wa-row"><button type="button" class="btn" id="vhdOwSave">Simpan</button></div>
  <h3 class="md-h3">Antrean terakhir</h3><div id="vhdOwAnt"></div>
  <h3 class="md-h3">Log bot</h3><pre id="vhdOwLog" class="md-log"></pre><div class="row wa-row"><button type="button" class="mini" id="vhdOwLogClr">Hapus log</button></div>`;
  $('#vhdOwAktif').checked = !!c.aktif; $('#vhdOwHar').value = c.harian; $('#vhdOwDtk').value = c.maks_detik; $('#vhdOwMb').value = c.maks_mb; $('#vhdOwOut').value = c.maks_out_kpx; $('#vhdOwKai').value = c.maks_kpx_ai; $('#vhdOwFps').value = c.ai_fps;
  $('#vhdOwTok').onclick = async () => {
    const b = $('#vhdOwTok'); if (b.dataset.tok && !(await konfirm('Buat token baru? Bot yang sedang jalan akan terputus sampai token barunya dipasang.', { ya: 'Buat baru' }))) return;
    try {
      const r = await rpc('vhd_owner_token', {}); if (r.error) return vhdOwnMsg(VHD_ERR[r.error] || r.error, true);
      b.dataset.tok = '1'; vhdEnvTampil(r.token);
      vhdOwnMsg('Token dibuat. Tekan "Salin isi .env" sekarang, hanya tampil sekali. Jangan bagikan / screenshot token ini.');
    } catch (x) { vhdOwnMsg(vhdNet(x), true); }
  };
  $('#vhdOwSetuju').onclick = async () => {
    try {
      const r = await rpc('vhd_owner_setuju', {}); if (r.error) return vhdOwnMsg(VHD_ERR[r.error] || r.error, true);
      vhdOwnMsg('Bot disetujui (sidik jari ' + (r.fp || '?') + '). Bot tersambung dalam beberapa detik.'); vhdOwnPoll(VHD.tok);
    } catch (x) { vhdOwnMsg(vhdNet(x), true); }
  };
  $('#vhdOwTokSet').onclick = async () => {
    const v = $('#vhdOwTokIn').value.replace(/\s+/g, '').replace(/^VHD_BOT_TOKEN=/, '');
    if (!/^[A-Za-z0-9_-]{16,100}$/.test(v)) return vhdOwnMsg(VHD_ERR.token_tidak_valid, true);
    if (!(await konfirm('Pasang token ini? Token lama langsung tidak berlaku dan bot harus memakai token ini di .env-nya.', { ya: 'Pasang' }))) return;
    try {
      const r = await rpc('vhd_owner_token_set', { p_token: v }); if (r.error) return vhdOwnMsg(VHD_ERR[r.error] || r.error, true);
      vhdEnvTampil(v); vhdOwnMsg('Token dipasang (sidik jari ' + (r.fp || '?') + '). Tempel isi .env di bawah ke panel lalu Stop dan Start bot.'); vhdOwnPoll(VHD.tok);
    } catch (x) { vhdOwnMsg(vhdNet(x), true); }
  };
  $('#vhdOwTokCek').onclick = async () => {
    const v = $('#vhdOwTokIn').value.replace(/\s+/g, '').replace(/^VHD_BOT_TOKEN=/, ''); if (!v) return vhdOwnMsg('Tempel token dulu.', true);
    try {
      const r = await rpc('vhd_owner_token_cek', { p_token: v }); if (r.error) return vhdOwnMsg(VHD_ERR[r.error] || r.error, true);
      vhdOwnMsg(r.cocok ? '✓ Token COCOK dengan yang ada di server (sidik jari ' + r.fp + ').' : '✗ Token TIDAK cocok dengan server (sidik jari token ini ' + r.fp + '). Buat / pasang token lagi, lalu salin ulang ke .env.', !r.cocok);
    } catch (x) { vhdOwnMsg(vhdNet(x), true); }
  };
  $('#vhdOwSave').onclick = async () => {
    try {
      const r = await rpc('vhd_owner_cfg', { p_aktif: $('#vhdOwAktif').checked, p_harian: +$('#vhdOwHar').value, p_detik: +$('#vhdOwDtk').value, p_mb: +$('#vhdOwMb').value, p_out_kpx: +$('#vhdOwOut').value, p_kpx_ai: +$('#vhdOwKai').value, p_ai_fps: +$('#vhdOwFps').value });
      if (r && r.error) return vhdOwnMsg(VHD_ERR[r.error] || r.error, true);
      vhdOwnMsg('Disimpan. Bot memakainya dalam beberapa detik.'); vhdOwnPoll(VHD.tok);
    } catch (e) { vhdOwnMsg(vhdNet(e), true); }
  };
  $('#vhdOwLogClr').onclick = async () => { try { await rpc('vhd_owner_log_hapus', {}); vhdOwnPoll(VHD.tok); } catch (e) { vhdOwnMsg(vhdNet(e), true); } };
}
function vhdOwnPaint() {
  const i = VHD.own; if (!i || !VHD.ownBuilt) return;
  const hidup = i.hb_umur != null && i.hb_umur < 45, sp = i.spek || {};
  const st = !i.token_set ? 'Belum tersambung (token belum dibuat / disetujui)' : hidup ? 'Bot online' : i.hb_umur == null ? 'Bot belum pernah tersambung' : `Bot offline (terakhir ${i.hb_umur} dtk lalu)`;
  const info = [i.versi, 'mesin: ' + ((i.model || []).join(', ') || '-'), sp.cpu_inti ? `CPU ${sp.cpu_inti} inti, ${sp.thread} thread` : '', sp.ram_total_mb ? `RAM bebas ${sp.ram_bebas_mb}/${sp.ram_total_mb} MB` : '', sp.disk_bebas_mb != null ? `disk bebas ${sp.disk_bebas_mb} MB` : '', `sukses ${i.ok} · gagal ${i.gagal}`].filter(Boolean).join(' · ');
  const ps = $('#vhdOwPasang'); if (ps) { ps.hidden = !i.pasang_kode; const k = $('#vhdOwKode'); if (k) k.textContent = i.pasang_kode || ''; }
  const fp = $('#vhdOwFp'); if (fp) fp.textContent = i.token_fp ? 'Sidik jari token di server: ' + i.token_fp + '. Bot menampilkan sidik jari yang sama di log panel kalau token benar.' : '';
  $('#vhdOwnSt').innerHTML = `<div class="wa-badge ${hidup ? 'wa-ok' : ''}"><i></i><b>${esc(st)}</b></div><p class="hint">${esc(info)}</p>`;
  $('#vhdOwAnt').innerHTML = i.antri.length ? i.antri.map(a => `<div class="md-ar"><b>#${a.id}</b> <span class="rw-b ${a.status === 'selesai' ? 'c' : 'b'}">${esc(a.status)}</span> <small>${esc(a.akun)} · ${esc((a.opsi || {}).engine || '')} ${esc((a.opsi || {}).skala || '')}× ${a.status === 'jalan' ? Math.round(a.persen) + '%' : ''}${a.pesan && a.status !== 'selesai' ? ' · ' + esc(a.pesan) : ''}</small></div>`).join('') : '<p class="hint">Belum ada.</p>';
  const log = $('#vhdOwLog'), near = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.textContent = i.log.map(x => `${vhdJam(x.waktu)} [${x.l}] ${x.t}`).join('\n') || 'Belum ada log.';
  if (near) log.scrollTop = log.scrollHeight;
}
