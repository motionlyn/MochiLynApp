/* AMZ CLOUDS (v312): halaman #amzcloud. Isi preset Alight Motion dengan foto / video sendiri lalu render MP4, semuanya dikerjakan bot Kuroko di PANEL (kuroko-bot/plugins/amz.js, Chromium headless membuka AM Preset Player), tersambung lewat Supabase (amzcloud-setup.sql).
   - Pengguna (akun Chat atau Owner): tempel link preset > Buka preset (bot menghitung slot media) > pilih foto / video tiap slot (boleh kosong = media bawaan preset) > Render. Foto / video diunggah ke CDN Zass (cdn.zass.in) dari browser, hasil MP4 diunggah bot ke CDN Zass.
   - "Tes cepat" = render 270p memakai media bawaan preset (sama seperti .amztes di bot WA), buat mengecek preset.
   - Pekerjaan berjalan di server: tab boleh ditutup, buka menu ini lagi dan pemantauan dilanjutkan (job terakhir diingat di perangkat ini).
   - Owner (halaman yang sama): buka / tutup menu, jatah render harian, maksimal media, antrean terakhir.
   Memakai: app, esc, $, rpc, isOwner, tokenNow, chat, needLogin, getToken, cfg (app.js / saldo.js), mdFetchCdn (mochidown.js). */
'use strict';

const AMZ = { tok: 0, st: null, busy: false, cancel: false, jobId: 0, slots: 0, url: '', files: {}, xhr: null, opt: { res: '720p', fps: '30', codec: 'h264' }, ownTok: 0, ownBuilt: false, msgT: 0, up: new WeakMap(), live: 0, main: false, cmd: '' };
const AMZ_PLAYER = 'https://am.zervida.my.id/runtime/preset.html';
const AMZ_ERR = {
  belum_masuk: 'Masuk dulu dengan akun Chat untuk memakai AMZ Clouds.', ditutup: 'AMZ Clouds sedang ditutup oleh Owner.', bot_mati: 'Server bot sedang offline. Coba lagi nanti.',
  opsi_tidak_valid: 'Pilihan tidak valid.', link_tidak_valid: 'Link preset tidak valid (harus diawali https://).', link_tidak_aman: 'Link preset tidak diizinkan.',
  masih_ada_proses: 'Kamu masih punya proses berjalan. Tunggu selesai atau batalkan dulu.', antrean_penuh: 'Antrean penuh, coba lagi sebentar.',
  bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', harian_tidak_valid: 'Jatah harian harus 0 - 100 (0 = tanpa batas).', media_tidak_valid: 'Maksimal media harus 1 - 50.', tidak_ada: 'Pekerjaan tidak ditemukan.'
};
const amzErr = r => r.error === 'batas_harian' ? `Jatah ${r.harian} render per 24 jam sudah habis. Coba lagi sekitar ${r.ulang_menit} menit lagi.`
  : r.error === 'diblokir' ? `Akunmu diblokir sementara. Sisa sekitar ${r.sisa} menit.`
  : r.error === 'media_terlalu_banyak' ? `Media terlalu banyak (maks ${r.batas}).` : (AMZ_ERR[r.error] || ('Gagal: ' + r.error));
const amzNet = e => { const t = String((e && e.message) || e); return /amz_|PGRST202|Could not find the function|404/.test(t) ? 'Fungsi database belum ada. Jalankan amzcloud-setup.sql di Supabase (SQL Editor).' : 'Koneksi bermasalah: ' + t.slice(0, 120); };
const amzWait = ms => new Promise(r => setTimeout(r, ms));
const amzMB = n => n >= 1048576 ? (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const amzLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };
const amzAktif = () => location.hash === '#amzcloud';
const amzDur = s => { s = Math.max(0, Math.round(s)); return s >= 3600 ? Math.floor(s / 3600) + ' j ' + Math.floor(s % 3600 / 60) + ' mnt' : s >= 60 ? Math.floor(s / 60) + ' mnt ' + (s % 60) + ' dtk' : s + ' dtk'; };
const amzRiw = () => { try { const a = JSON.parse(amzLS('amz:riw') || '[]'); return Array.isArray(a) ? a.filter(x => x && /^https:\/\//.test(x.url)).slice(0, 10) : []; } catch (e) { return []; } };
const amzRiwTambah = h => { const a = amzRiw().filter(x => x.url !== h.url); a.unshift({ url: h.url, nama: h.nama, ukuran: h.ukuran, res: h.res, fps: h.fps, t: Date.now() }); amzLS('amz:riw', JSON.stringify(a.slice(0, 10))); };
function amzMsg(t, bad) { const el = $('#amzMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; }

function viewAmzCloud() {
  document.title = 'AMZ Clouds – MochiLyn';
  AMZ.tok++; AMZ.live = 0; AMZ.st = null; AMZ.busy = false; AMZ.cancel = true; AMZ.slots = 0; AMZ.files = {}; AMZ.ownBuilt = false; AMZ.ownTok++;
  const sv = (k, ok, d) => { const v = amzLS('amz:' + k); return ok.includes(v) ? v : d; };
  AMZ.opt = { res: sv('res', ['270p', '360p', '480p', '720p', '960p', '1080p'], '720p'), fps: sv('fps', ['24', '30', '60'], '30'), codec: sv('codec', ['h264', 'h265', 'vp9', 'vp8'], 'h264') };
  AMZ.url = amzLS('amz:url') || '';
  const seg = (id, arr, cur) => `<div class="up-seg" id="${id}">${arr.map(([v, t]) => `<button type="button" class="mini${String(v) === String(cur) ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}</div>`;
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>AMZ Clouds</h1>
  <p class="hint">Isi <b>preset Alight Motion</b> dengan foto / video kamu lalu render jadi MP4. Dikerjakan di server MochiLyn (bukan di HP kamu), jadi <b>bisa menunggu beberapa menit</b>: tab boleh ditutup, buka menu ini lagi nanti. Perlu masuk akun Chat.</p>
  <div class="up-grp"><b>Mode render</b><div class="up-seg" id="amzMode"><button type="button" class="mini" data-v="cloud">☁️ Clouds (server)</button><button type="button" class="mini" data-v="native">📱 Native (HP / PC kamu)</button></div></div>
  <div id="amzNative" hidden>
    <p class="hint">Render memakai CPU + GPU perangkatmu, jadi tanpa antrean dan tanpa jatah. Tempel link preset, pilih media, lalu ekspor di dalam kotak di bawah. Biarkan layar menyala dan tetap di menu ini sampai selesai. Kalau kotaknya kosong, pakai mode Clouds.</p>
    <div class="up-row"><button type="button" class="mini" id="amzFull">⛶ Layar penuh</button></div>
    <iframe id="amzFrame" title="Pemutar preset (native)" allow="autoplay; fullscreen; clipboard-read; clipboard-write; web-share" allowfullscreen style="width:100%;height:80vh;border:0;border-radius:12px"></iframe>
  </div>
  <div id="amzCloudBox">
  <section class="notice up-box">
    <div id="amzSt" class="wa-badge"><i></i><span>Memeriksa server…</span></div><p class="hint" id="amzStInfo"></p>
    <h2>1. Preset</h2>
    <label class="fld">Link preset (Alight Motion, Google Drive, atau URL .xml)<input type="url" id="amzUrl" placeholder="https://alightcreative.com/am/share/…" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(AMZ.url)}"></label>
    <div class="up-row"><button type="button" class="btn" id="amzOpen">📂 Buka preset</button></div>
  </section>
  <section class="notice up-box" id="amzStep2" hidden>
    <h2>2. Media tiap slot</h2><p class="hint" id="amzSlotInfo"></p><div id="amzSlots"></div>
    <h2>3. Render</h2>
    <div class="up-grp"><b>Resolusi</b>${seg('amzRes', [['270p', '270p'], ['360p', '360p'], ['480p', '480p'], ['720p', '720p'], ['960p', '960p'], ['1080p', '1080p']], AMZ.opt.res)}</div>
    <div class="up-grp"><b>FPS</b>${seg('amzFps', [['24', '24'], ['30', '30'], ['60', '60']], AMZ.opt.fps)}</div>
    <div class="up-grp"><b>Codec</b>${seg('amzCodec', [['h264', 'H.264'], ['h265', 'H.265'], ['vp9', 'VP9'], ['vp8', 'VP8']], AMZ.opt.codec)}</div>
    <p class="hint">Render memakai WebGL software di server, jadi makin besar resolusi makin lama. Mulai dari 480p / 720p. Kalau codec tidak didukung server, otomatis diganti lalu dikonversi ke MP4.</p>
    <div class="up-row"><button type="button" class="mini" id="amzPrev">👁 Preview dulu</button><button type="button" class="btn" id="amzGo">▶ Render</button><button type="button" class="mini" id="amzTes">Tes cepat (media bawaan, 270p)</button></div>
  </section>
  <section class="notice up-box" id="amzLive" hidden>
    <h2>Preview</h2><img id="amzLiveImg" alt="Preview preset dari server" style="display:block;max-width:100%;max-height:70vh;margin:0 auto">
    <div class="up-row"><button type="button" class="btn" id="amzPlay" disabled>▶ Play</button><button type="button" class="mini" id="amzTutup">Tutup preview</button></div>
    <p class="hint">Gambar dikirim langsung dari server, jadi patah-patah dan tanpa suara. Hasil render lebih mulus. Preview tertutup sendiri setelah 2 menit.</p>
  </section>
  <section class="notice up-box">
    <div class="up-row"><button type="button" class="mini" id="amzStop" hidden>■ Batalkan</button></div>
    <progress id="amzPg" class="esr-pg" max="100" value="0" hidden></progress>
    <p id="amzMsg" class="hint" aria-live="polite"></p>
    <div id="amzRes"></div>
  </section>
  <section class="notice up-box"><h2>Hasil terakhir</h2><div id="amzHist"></div></section>
  </div>
  <div id="amzOwn"></div>`;
  const mode = v => {
    const n = v === 'native', f = $('#amzFrame');
    $('#amzNative').hidden = !n; $('#amzCloudBox').hidden = n; amzLS('amz:mode', v);
    if (n && !f.getAttribute('src')) f.src = AMZ_PLAYER;   // dimuat hanya kalau dipakai; tidak dimuat ulang saat ganti mode
    document.querySelectorAll('#amzMode button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  };
  document.querySelectorAll('#amzMode button').forEach(b => b.onclick = () => mode(b.dataset.v));
  $('#amzFull').onclick = () => { const f = $('#amzFrame'); const m = f.requestFullscreen || f.webkitRequestFullscreen; if (m) m.call(f); };
  mode(amzLS('amz:mode') === 'native' ? 'native' : 'cloud');
  const segOn = (id, key) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => {
    if (AMZ.busy) return; AMZ.opt[key] = b.dataset.v; amzLS('amz:' + key, b.dataset.v);
    document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b));
  });
  segOn('amzRes', 'res'); segOn('amzFps', 'fps'); segOn('amzCodec', 'codec');
  $('#amzOpen').onclick = () => amzBuka();
  $('#amzGo').onclick = () => amzGas(false);
  $('#amzPrev').onclick = () => amzGas(false, true);
  $('#amzTutup').onclick = () => amzBatal();
  $('#amzPlay').onclick = () => { AMZ.cmd = AMZ.main ? 'pause' : 'play'; $('#amzPlay').disabled = true; };
  $('#amzTes').onclick = () => amzGas(true);
  $('#amzStop').onclick = () => amzBatal();
  amzRiwTampil(); amzOwnInit();
  const my = AMZ.tok; amzStLoop(my);
  const j = +amzLS('amz:job'); if (j) { AMZ.busy = true; amzBusyUi(true); amzIkuti(j, my).finally(() => { if (my === AMZ.tok) { AMZ.busy = false; amzBusyUi(false); } }); }
}

/* ---------- status server ---------- */
async function amzStLoop(my) {
  if (my !== AMZ.tok || !amzAktif()) return;
  try { AMZ.st = await rpc('amz_status', { p_token: tokenNow() }); if (my === AMZ.tok) amzPaintSt(); }
  catch (e) { const el = $('#amzSt'); if (el && my === AMZ.tok) { el.className = 'wa-badge'; el.innerHTML = '<i></i><span>' + esc(amzNet(e)) + '</span>'; } }
  setTimeout(() => amzStLoop(my), document.hidden ? 30000 : 12000);
}
function amzPaintSt() {
  const s = AMZ.st, el = $('#amzSt'); if (!s || !el) return;
  let cls = '', t;
  if (!s.aktif && !s.owner) t = 'AMZ Clouds sedang ditutup oleh Owner.';
  else if (!s.bot_online) t = 'Server bot offline. Coba lagi nanti.';
  else { cls = 'wa-ok'; t = 'Server online'; }
  el.className = 'wa-badge ' + cls; el.innerHTML = '<i></i><span>' + esc(t) + '</span>';
  const bits = [];
  if (s.bot_online) { if (s.antrean) bits.push('antrean: ' + s.antrean); if (!s.owner && s.harian > 0) bits.push(`jatahmu: ${s.terpakai}/${s.harian} render per 24 jam`); bits.push(`maks ${s.maks_media} media`); }
  const inf = $('#amzStInfo'); if (inf) inf.textContent = bits.join(' · ');
}

function amzBusyUi(b) {
  const ids = ['#amzOpen', '#amzGo', '#amzPrev', '#amzTes', '#amzUrl'];
  ids.forEach(i => { const e = $(i); if (e) e.disabled = !!b; });
  const st = $('#amzStop'), pg = $('#amzPg'); if (st) st.hidden = !b; if (pg) pg.hidden = !b;
  document.querySelectorAll('#amzRes button,#amzFps button,#amzCodec button,#amzSlots input').forEach(x => { x.disabled = !!b; });
}
const amzLogin = () => { if (!isOwner() && !chat) { needLogin('Masuk atau daftar dulu untuk memakai AMZ Clouds.'); return false; } return true; };

/* ---------- 1) buka preset ---------- */
async function amzBuka() {
  if (!amzLogin() || AMZ.busy) return; const my = AMZ.tok;
  const url = ($('#amzUrl').value || '').trim();
  if (!/^https:\/\/\S{4,}$/i.test(url)) return amzMsg('Tempel link preset yang diawali https:// (Alight Motion, Google Drive, atau URL .xml).', true);
  amzLS('amz:url', url); AMZ.url = url;
  AMZ.busy = true; AMZ.cancel = false; amzBusyUi(true); $('#amzRes').innerHTML = ''; $('#amzPg').value = 0;
  try {
    amzMsg('Mengirim ke server…');
    const r = await rpc('amz_kirim', { p_token: tokenNow(), p_aksi: 'buka', p_url: url, p_opsi: {} });
    if (r.error) { amzMsg(amzErr(r), true); return; }
    amzLS('amz:job', String(r.id)); await amzIkuti(r.id, my);
  } catch (e) { if (my === AMZ.tok) amzMsg((e && e.userMsg) || amzNet(e), true); }
  finally { if (my === AMZ.tok) { AMZ.busy = false; amzBusyUi(false); } }
}
function amzSlotsUi(n) {
  AMZ.slots = n; AMZ.files = {};
  const max = (AMZ.st && AMZ.st.maks_media) || 12;
  $('#amzStep2').hidden = false;
  $('#amzSlotInfo').textContent = `Preset punya ${n} slot media. Pilih foto / video untuk slot yang mau diganti (JPG / PNG / WebP / MP4, maks 25 MB per file${n > max ? `, maks ${max} media per render` : ''}). Yang dikosongkan memakai media bawaan preset.`;
  $('#amzSlots').innerHTML = Array.from({ length: n }, (_, i) => `<label class="fld">Slot ${i + 1}<input type="file" data-slot="${i + 1}" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"></label>`).join('');
  document.querySelectorAll('#amzSlots input').forEach(inp => inp.onchange = () => {
    const f = inp.files && inp.files[0], k = +inp.dataset.slot;
    if (!f) { delete AMZ.files[k]; return; }
    if (f.size > 25 * 1048576) { inp.value = ''; delete AMZ.files[k]; return amzMsg(`Slot ${k}: file ${amzMB(f.size)} terlalu besar (maks 25 MB).`, true); }
    if (!/^(image\/(jpeg|png|webp)|video\/(mp4|quicktime|webm))$/.test(f.type)) { inp.value = ''; delete AMZ.files[k]; return amzMsg(`Slot ${k}: hanya JPG / PNG / WebP / MP4 / MOV / WebM.`, true); }
    AMZ.files[k] = f; amzMsg('');
  });
}

/* ---------- unggah media ke CDN Zass ---------- */
const AMZ_ZASS = 'https://cdn.zass.in';
const amzUpErr = m => { const e = new Error(m); e.userMsg = m; return e; };
function amzXhr(url, fd, headers, onP, my) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open('POST', url); x.responseType = 'text'; x.timeout = 10 * 60000;
    Object.keys(headers || {}).forEach(k => x.setRequestHeader(k, headers[k]));
    x.upload.onprogress = e => { if (e.lengthComputable && my === AMZ.tok) onP(e.loaded / e.total); };
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch (e) { /* bukan JSON */ } ok({ status: x.status, json: j }); };
    x.onerror = () => no(new Error('jaringan')); x.ontimeout = () => no(new Error('waktu habis')); x.onabort = () => no(new Error('dibatalkan'));
    AMZ.xhr = x; x.send(fd);
  });
}
async function amzUpload(f, nama, onP, my) {
  // 1) langsung dari browser ke CDN Zass (jalan kalau CDN mengizinkan CORS)
  try {
    const fd = new FormData(); fd.append('file', f, nama);
    const r = await amzXhr(AMZ_ZASS + '/upload', fd, null, onP, my), j = r.json;
    if (j && j.success !== false && typeof j.url === 'string' && /^https:\/\/cdn\.zass\.in\/\S{3,300}$/.test(j.url)) return j.url;
  } catch (e) { if (AMZ.cancel || my !== AMZ.tok) throw amzUpErr('Dibatalkan.'); /* kemungkinan CORS: pakai Edge Function */ }
  if (AMZ.cancel || my !== AMZ.tok) throw amzUpErr('Dibatalkan.');
  // 2) cadangan: Edge Function (foto = esrgan-upload, video = vhd-upload; server yang meneruskan ke CDN Zass, maks 50 MB)
  const fn = /^image\//.test(f.type) ? 'esrgan-upload' : 'vhd-upload';
  const fd = new FormData(); fd.append('file', f, nama); fd.append('token', tokenNow() || '');
  const h = { apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  let r; try { r = await amzXhr((cfg.SUPABASE_URL || '') + '/functions/v1/' + fn, fd, h, onP, my); } catch (e) { throw amzUpErr('Tidak bisa terhubung ke CDN Zass maupun server. Cek koneksi.'); }
  if (r.status === 404) throw amzUpErr(`CDN Zass menolak unggahan dari browser (CORS). Owner: pasang Edge Function "${fn}".`);
  if (r.status === 401 || r.status === 403) throw amzUpErr(`Edge Function ${fn} menolak (JWT). Matikan "Enforce JWT Verification" di fungsi itu.`);
  const j = r.json; if (!j) throw amzUpErr('Balasan server tidak terbaca.');
  if (j.url) return j.url;
  throw amzUpErr('Unggah gagal: ' + (j.detail || j.error || 'tidak diketahui'));
}

/* ---------- 2) render ---------- */
async function amzGas(tes, lihat) {
  if (!amzLogin() || AMZ.busy || !AMZ.slots) return; const my = AMZ.tok;
  const o = { ...AMZ.opt }, ks = Object.keys(AMZ.files).map(Number).sort((a, b) => a - b);
  AMZ.busy = true; AMZ.cancel = false; amzBusyUi(true); $('#amzRes').innerHTML = ''; const pg = $('#amzPg'); pg.value = 0;
  try {
    const media = [];
    if (!tes) {
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i], f = AMZ.files[k], ext = /png/.test(f.type) ? 'png' : /webp/.test(f.type) ? 'webp' : /quicktime/.test(f.type) ? 'mov' : /webm/.test(f.type) ? 'webm' : /mp4/.test(f.type) ? 'mp4' : 'jpg';
        const url = AMZ.up.get(f) || await amzUpload(f, `amz-s${k}-${Date.now()}.${ext}`, p => { amzMsg(`Mengunggah media slot ${k} (${i + 1}/${ks.length})… ${Math.round(p * 100)}%`); pg.value = (i + p) / ks.length * 30; }, my);
        if (my !== AMZ.tok) return; if (AMZ.cancel) { amzMsg('Dibatalkan.'); return; }
        AMZ.up.set(f, url); media.push({ slot: k, url });
      }
    }
    amzMsg('Mengirim ke server…'); pg.value = 0;
    const opsi = tes ? { res: '270p', fps: '24', codec: o.codec, tes: true, media: [] } : { res: o.res, fps: o.fps, codec: o.codec, tes: false, media };
    const r = await rpc('amz_kirim', { p_token: tokenNow(), p_aksi: lihat ? 'lihat' : 'gas', p_url: AMZ.url, p_opsi: opsi });
    if (r.error) { amzMsg(amzErr(r), true); return; }
    amzLS('amz:job', String(r.id)); await amzIkuti(r.id, my);
  } catch (e) { if (my === AMZ.tok) amzMsg((e && e.userMsg) || amzNet(e), true); }
  finally { if (my === AMZ.tok) { AMZ.busy = false; amzBusyUi(false); } }
}
async function amzBatal() {
  AMZ.cancel = true; try { if (AMZ.xhr) AMZ.xhr.abort(); } catch (e) { /* abaikan */ }
  const id = +amzLS('amz:job') || AMZ.jobId;
  if (id) { try { await rpc('amz_batal', { p_token: tokenNow(), p_id: id }); } catch (e) { /* abaikan */ } }
  amzMsg('Membatalkan…');
}
async function amzIkuti(id, my) {
  AMZ.jobId = id; let gagalBeruntun = 0;
  for (;;) {
    if (my !== AMZ.tok || !amzAktif()) return;
    let r;
    try { r = await rpc('amz_cek', { p_token: tokenNow(), p_id: id }); gagalBeruntun = 0; }
    catch (e) { if (++gagalBeruntun > 20) { amzMsg(amzNet(e), true); return; } await amzWait(4000); continue; }
    if (my !== AMZ.tok) return;
    if (r.error) { amzLS('amz:job', null); if (r.error !== 'tidak_ada') amzMsg(amzErr(r), true); return; }
    const pg = $('#amzPg'); if (pg) pg.value = r.persen || 0;
    if (r.aksi === 'lihat') {
      if (r.status === 'jalan' && r.persen >= 50) { amzLive(id, my); amzMsg('Preview jalan. Tutup preview dulu sebelum render.'); await amzWait(3000); continue; }
      if (r.status !== 'baru' && r.status !== 'jalan') { amzLiveStop(); amzLS('amz:job', null); amzMsg(r.status === 'gagal' ? '❌ ' + (r.pesan || 'Preview gagal.') : 'Preview ditutup. Siap dirender.', r.status === 'gagal'); return; }
    }
    if (r.status === 'baru') amzMsg(r.bot_online ? `Menunggu giliran… antrean ke-${r.posisi || 1}.` : 'Menunggu server bot menyala…');
    else if (r.status === 'jalan') amzMsg(`${r.pesan || 'Memproses…'} (${Math.round(r.persen || 0)}%) · sudah berjalan ${amzDur(r.mulai_detik || 0)}. Boleh tutup tab, buka menu ini lagi nanti.`);
    else {
      amzLS('amz:job', null);
      if (r.status === 'selesai' && r.hasil) {
        if (r.aksi === 'buka') { amzMsg(`Preset terbuka ✓ (${r.hasil.slots} slot media).`); amzSlotsUi(+r.hasil.slots || 0); }
        else { amzMsg('Selesai ✓'); amzHasil(r.hasil); }
      } else if (r.status === 'batal') amzMsg('Dibatalkan.');
      else amzMsg('❌ ' + (r.pesan || 'Gagal memproses.'), true);
      return;
    }
    await amzWait(r.status === 'baru' ? 4000 : 3000);
  }
}

/* ---------- preview realtime ---------- */
async function amzLive(id, my) {
  if (AMZ.live === id) return; AMZ.live = id; AMZ.main = false; AMZ.cmd = '';
  let seq = 0;
  $('#amzLiveImg').removeAttribute('src'); $('#amzLive').hidden = false;
  while (AMZ.live === id && my === AMZ.tok && amzAktif()) {
    const cmd = AMZ.cmd; AMZ.cmd = '';
    try {
      const r = await rpc('amz_lihat', { p_token: tokenNow(), p_id: id, p_seq: seq, p_cmd: cmd });
      if (AMZ.live !== id || my !== AMZ.tok) return;
      if (r.img) {
        seq = r.seq; AMZ.main = !!r.main; $('#amzLiveImg').src = 'data:image/jpeg;base64,' + r.img;
        const b = $('#amzPlay'); b.disabled = false; b.textContent = AMZ.main ? '⏸ Pause' : '▶ Play';
      }
    } catch (e) { if (cmd) AMZ.cmd = cmd; amzMsg(amzNet(e), true); }
    await amzWait(600);
  }
}
function amzLiveStop() { AMZ.live = 0; const el = $('#amzLive'); if (el) el.hidden = true; const b = $('#amzPlay'); if (b) b.disabled = true; }

/* ---------- hasil ---------- */
function amzHasilHtml(h) {
  const info = `${h.res || ''} · ${h.fps || ''} fps · ${h.codec || ''} · ${amzMB(h.ukuran || 0)} · ${amzDur(h.detik || 0)} render`;
  return `<video class="vhd-vid" controls playsinline preload="metadata" src="${esc(h.url)}"></video>
    <div class="up-row"><button type="button" class="btn" data-dl>⬇ Unduh</button><a class="mini" href="${esc(h.url)}" target="_blank" rel="noopener">Buka di tab baru</a></div>
    <p class="hint">${esc(h.nama || '')} · ${esc(info)}</p><p class="hint">Link CDN Zass: <a href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.url)}</a> <button type="button" class="mini" data-cp>Salin</button></p>`;
}
function amzPasang(box, h) {
  const cp = box.querySelector('[data-cp]'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(h.url); cp.textContent = 'Tersalin ✓'; } catch (e) { prompt('Salin link:', h.url); } };
  const dl = box.querySelector('[data-dl]'); if (dl) dl.onclick = async () => {
    const t0 = dl.textContent; dl.disabled = true; dl.textContent = 'Mengunduh…';
    try {
      const bl = await (await mdFetchCdn(h.url)).blob(), u = URL.createObjectURL(new Blob([bl], { type: 'video/mp4' })), a = document.createElement('a');
      a.href = u; a.download = h.nama || 'AMZ-Clouds.mp4'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); dl.textContent = 'Terunduh ✓';
    } catch (e) { dl.textContent = t0; window.open(h.url, '_blank', 'noopener'); amzMsg('Unduhan langsung gagal, link CDN dibuka di tab baru (tekan lama video > simpan).', true); }
    dl.disabled = false; setTimeout(() => { if (dl.textContent === 'Terunduh ✓') dl.textContent = t0; }, 4000);
  };
}
function amzHasil(h) {
  const box = $('#amzRes'); if (!box || !h || !/^https:\/\//.test(h.url || '')) return;
  box.innerHTML = amzHasilHtml(h); amzPasang(box, h); amzRiwTambah(h); amzRiwTampil();
}
function amzRiwTampil() {
  const el = $('#amzHist'); if (!el) return; const a = amzRiw();
  if (!a.length) { el.innerHTML = '<p class="hint">Belum ada. Hasil render-mu muncul di sini (diingat di perangkat ini; linknya permanen di CDN Zass).</p>'; return; }
  el.innerHTML = a.map((x, i) => `<div class="up-row"><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nama || 'AMZ.mp4')}</a><span class="hint">${esc(x.res || '')} · ${amzMB(x.ukuran || 0)}</span><button type="button" class="mini" data-i="${i}">Putar</button></div>`).join('');
  el.querySelectorAll('button[data-i]').forEach(b => b.onclick = () => { const h = a[+b.dataset.i], box = $('#amzRes'); if (!box) return; box.innerHTML = amzHasilHtml(h); amzPasang(box, h); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
}

/* ---------- Owner ---------- */
function amzOwnMsg(t, bad) { const el = $('#amzOwnMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; clearTimeout(AMZ.msgT); if (t) AMZ.msgT = setTimeout(() => { const e = $('#amzOwnMsg'); if (e) e.textContent = ''; }, 8000); }
function amzOwnInit() {
  const box = $('#amzOwn'); if (!box || !isOwner()) return;
  box.innerHTML = '<details class="notice wa-card" id="amzOwnD"><summary><b>Pengaturan AMZ Clouds (Owner)</b></summary><div id="amzOwnBody"><p class="hint">Memuat…</p></div></details>';
  $('#amzOwnD').addEventListener('toggle', () => { if ($('#amzOwnD').open) { AMZ.ownTok++; amzOwnLoop(AMZ.ownTok, AMZ.tok); } else AMZ.ownTok++; });
}
async function amzOwnLoop(my, page) {
  const d = $('#amzOwnD'); if (my !== AMZ.ownTok || page !== AMZ.tok || !amzAktif() || !d || !d.open || !isOwner()) return;
  try {
    const r = await rpc('amz_owner_info', {}); if (page !== AMZ.tok) return;
    if (r && r.error) { const b = $('#amzOwnBody'); if (b && !AMZ.ownBuilt) b.innerHTML = '<p class="err">' + esc(AMZ_ERR[r.error] || r.error) + '</p>'; }
    else { if (!AMZ.ownBuilt) amzOwnBuild(r); amzOwnPaint(r); }
  } catch (e) { const b = $('#amzOwnBody'); if (b && !AMZ.ownBuilt) b.innerHTML = '<p class="err">' + esc(amzNet(e)) + '</p>'; }
  setTimeout(() => amzOwnLoop(my, page), document.hidden ? 10000 : 4000);
}
function amzOwnBuild(r) {
  AMZ.ownBuilt = true; const c = r.cfg;
  $('#amzOwnBody').innerHTML = `<div id="amzOwnSt" class="hint"></div><p id="amzOwnMsg" class="hint" aria-live="polite"></p>
  <p class="hint">Bot = Kuroko di panel (plugins/amz.js, v312+). Tidak ada token baru: dipakai <code>WA_BOT_TOKEN</code> yang sudah ada di <code>kuroko-bot/.env</code> (plus SUPABASE_URL &amp; SUPABASE_KEY). Jalankan <code>amzcloud-setup.sql</code> sekali di Supabase.</p>
  <label class="fld"><span><input type="checkbox" id="amzOwAktif"${c.aktif ? ' checked' : ''}> Menu terbuka untuk pengguna</span></label>
  <label class="fld">Jatah render per akun per 24 jam (0 = tanpa batas)<input type="number" id="amzOwHarian" min="0" max="100" value="${+c.harian}"></label>
  <label class="fld">Maksimal media per render<input type="number" id="amzOwMedia" min="1" max="50" value="${+c.maks_media}"></label>
  <div class="up-row"><button type="button" class="btn" id="amzOwSimpan">Simpan</button></div><h3 class="md-h3">Antrean terakhir</h3><div id="amzOwAnt"></div>`;
  $('#amzOwSimpan').onclick = async () => {
    try {
      const j = await rpc('amz_owner_cfg', { p_aktif: $('#amzOwAktif').checked, p_harian: +$('#amzOwHarian').value, p_maks_media: +$('#amzOwMedia').value });
      amzOwnMsg(j.error ? (AMZ_ERR[j.error] || j.error) : 'Tersimpan ✓', !!j.error);
    } catch (e) { amzOwnMsg(amzNet(e), true); }
  };
}
function amzOwnPaint(r) {
  const st = $('#amzOwnSt'); if (st) st.textContent = `Bot: ${r.hb_umur == null ? 'belum pernah online' : r.hb_umur < 45 ? 'online' : 'offline (' + amzDur(r.hb_umur) + ' lalu)'}${r.versi ? ' · ' + r.versi : ''} · berhasil ${r.ok} · gagal ${r.gagal}`;
  const a = $('#amzOwAnt'); if (a) a.innerHTML = (r.antri || []).length ? r.antri.map(x => `<p class="hint">#${x.id} ${esc(x.akun)} · ${x.aksi} · ${esc(x.status)}${x.status === 'jalan' ? ' ' + Math.round(x.persen) + '%' : ''}${x.pesan ? ' · ' + esc(x.pesan) : ''}</p>`).join('') : '<p class="hint">Kosong.</p>';
}
