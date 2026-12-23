/* MOCHIDOWN (v187): halaman #down, downloader video / audio lewat yt-dlp yang jalan di panel Pterodactyl (folder mochidown-bot/), tersambung lewat Supabase (mochidown-setup.sql).
   - Pengguna (akun Chat atau Owner): tempel link > "Cek link" > pilih Video (144p-4K) atau Audio (MP3 / M4A) > pilih simpan di "Browser saya" atau "CDN Zass" > Unduh.
   - Browser: file diambil dari server panel (atau CDN sebagai perantara), disimpan di riwayat browser (IndexedDB, db "mochilyn-down") + tombol unduh. CDN Zass: link permanen cdn.zass.in.
   - Nama file: [MochiLyn]-{Judul}-({Resolusi}).{ekstensi}  (dibuat oleh bot; contoh: [MochiLyn]-Judul Video-(720p).mp4).
   - Owner (di halaman yang sama): token bot, batas (jatah harian, durasi, ukuran, batas CDN, lama simpan sementara), cookies.txt, perbarui yt-dlp, restart / matikan, antrean, log.
   Pekerjaan berjalan di server, jadi kalau halaman ditutup saat mengunduh, buka MochiDown lagi: proses dilanjutkan dipantau (job terakhir diingat di perangkat ini).
   Memakai: app, esc, $, rpc, isOwner, tokenNow, chat, needLogin (app.js / saldo.js), kabar, konfirm (dialog.js). */
'use strict';

const MD = { tok: 0, st: null, url: '', info: null, tipe: 'video', pil: null, simpan: 'browser', busy: false, msgT: 0, own: null, ownBuilt: false, ownTok: 0, rec: null };
const MD_ERR = {
  belum_masuk: 'Masuk dulu dengan akun Chat untuk memakai MochiDown.', ditutup: 'MochiDown sedang ditutup oleh Owner.', bot_mati: 'Bot panel sedang offline. Coba lagi nanti.',
  link_tidak_valid: 'Link tidak valid (harus diawali http:// atau https://).', link_tidak_aman: 'Link ke alamat lokal tidak diizinkan.', terlalu_banyak: 'Kamu masih punya 3 proses berjalan. Tunggu salah satunya selesai.',
  antrean_penuh: 'Antrean penuh, coba lagi sebentar.', terlalu_cepat: 'Terlalu banyak cek link. Tunggu beberapa menit.', opsi_tidak_valid: 'Pilihan kualitas tidak valid.', jenis_tidak_valid: 'Jenis tidak valid.',
  bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', token_belum_dibuat: 'Buat token bot dulu (bagian "Sambungkan panel").', sudah_antre: 'Perintah itu sudah diantrekan, tunggu bot memprosesnya.', aksi_tidak_valid: 'Aksi tidak valid.',
  harian_tidak_valid: 'Jatah harian harus 0 - 500 (0 = tanpa batas).', menit_tidak_valid: 'Durasi maksimal harus 1 - 600 menit.', mb_tidak_valid: 'Ukuran maksimal harus 5 - 2000 MB.', cdn_tidak_valid: 'Batas CDN harus 1 - 2000 MB.',
  simpan_tidak_valid: 'Lama simpan sementara harus 5 - 1440 menit.', isian_terlalu_panjang: 'Cookies terlalu panjang.'
};
const MD_MIME = { mp4: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', opus: 'audio/ogg', ogg: 'audio/ogg', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac' };
const mdErr = r => r.error === 'batas_harian' ? `Jatah unduhan ${r.harian} per 24 jam sudah habis. Coba lagi sekitar ${r.ulang_menit} menit lagi.`
  : r.error === 'diblokir' ? `Akunmu diblokir sementara. Sisa sekitar ${r.sisa} menit.` : (MD_ERR[r.error] || ('Gagal: ' + r.error));
const mdNet = e => { const t = String((e && e.message) || e); return /md_status|md_kirim|md_cek|md_owner|PGRST202|Could not find the function|404/.test(t) ? 'Fungsi database belum ada. Jalankan mochidown-setup.sql di Supabase > SQL Editor.' : 'Koneksi bermasalah. Coba lagi.'; };
const mdWait = ms => new Promise(r => setTimeout(r, ms));
const mdMB = n => n >= 1048576 ? (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const mdDur = s => { s = Math.round(+s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), d = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(d).padStart(2, '0'); };
const mdJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };
const mdLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };
const mdAktif = () => location.hash === '#down';

/* v242: jaga posisi layar. Dulu menekan Unduh menghapus kartu pratinjau yang tinggi, sehingga halaman tiba-tiba melompat ke bawah (ke Riwayat).
   Sekarang elemen pengganti (kotak proses / hasil) muncul tepat di tempat elemen yang ditekan tadi berada di layar. */
const mdTop = sel => { const el = $(sel); return el ? el.getBoundingClientRect().top : null; };
function mdPulih(top, sel) {
  const el = $(sel); if (top == null || !el) return;
  const dy = el.getBoundingClientRect().top - top;
  if (Math.abs(dy) > 2) window.scrollBy({ top: dy, left: 0, behavior: 'instant' });
}
function mdMsg(t, bad) {
  const el = $('#mdMsg'); if (!el) return;
  el.textContent = t || ''; el.className = bad ? 'err' : 'hint';
}

/* ---------- riwayat di browser (IndexedDB) ---------- */
let mdP = null;
const mdDb = () => mdP || (mdP = new Promise((ok, no) => {
  const q = indexedDB.open('mochilyn-down', 1);
  q.onupgradeneeded = () => { const s = q.result.createObjectStore('h', { keyPath: 'id', autoIncrement: true }); s.createIndex('waktu', 'waktu'); };
  q.onsuccess = () => ok(q.result); q.onerror = () => { mdP = null; no(q.error); };
}));
const mdTx = (mode, fn) => mdDb().then(db => new Promise((ok, no) => {
  const t = db.transaction('h', mode); const r = fn(t.objectStore('h'));
  t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('batal'));
}));
const mdAdd = rec => mdTx('readwrite', s => s.add(rec));
const mdGet = id => mdTx('readonly', s => s.get(id));
const mdDel = id => mdTx('readwrite', s => s.delete(id));
const mdList = () => mdTx('readonly', s => s.getAll()).then(a => (a || []).sort((x, y) => y.waktu - x.waktu));

function mdSimpanBlob(blob, nama) {
  const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nama; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 120000);
}
/* CDN Zass tidak mengirim izin CORS: kalau fetch langsung ditolak, file diambil lewat Edge Function "md-dl" (supabase-functions/md-dl) yang meneruskannya dengan CORS */
function mdViaEdge(url) { const b = (window.APP_CONFIG || {}).SUPABASE_URL || ''; return b && /^https:\/\/cdn\.zass\.in\//.test(url) ? b + '/functions/v1/md-dl?u=' + encodeURIComponent(url) : ''; }
async function mdUnduhRec(r, btn) {
  if (r.blob) return mdSimpanBlob(r.blob, r.nama);
  if (!r.cdn) return;
  const lbl = btn ? btn.textContent : '', mime = MD_MIME[r.ext] || 'application/octet-stream';
  try {
    if (btn) btn.disabled = true;
    const blob = await mdAmbil(r.cdn, r.size, mime, (p, n) => { if (btn) btn.textContent = '⬇ ' + (p ? Math.round(p * 100) + '%' : mdMB(n)); });
    mdSimpanBlob(blob, r.nama);
  } catch (e) {
    window.open(r.cdn, '_blank', 'noopener');
    kabar('Tidak bisa mengunduh langsung ke perangkat, file dibuka di tab baru (tahan lama > Unduh). Pastikan sudah masuk akun (unduhan lewat server scrape-fetch).');
  } finally { if (btn) { btn.disabled = false; btn.textContent = lbl; } }
}
/* ambil file ke memori dengan progres (dipakai untuk server panel dan CDN) */
/* v231: ambil file CDN Zass dengan 3 jalur: 1) langsung, 2) Edge Function md-dl, 3) Edge Function scrape-fetch mode media (sudah terpasang untuk menu Scrape / Nimegami, tidak perlu pasang apa pun) */
async function mdViaScrape(url) {
  const cf = window.APP_CONFIG || {}, h = { 'Content-Type': 'application/json', apikey: cf.SUPABASE_ANON_KEY || '' };
  if (typeof isOwner === 'function' && isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  const r = await fetch((cf.SUPABASE_URL || '') + '/functions/v1/scrape-fetch', { method: 'POST', headers: h, body: JSON.stringify({ token: (typeof tokenNow === 'function' && tokenNow()) || '', url, method: 'GET', media: true }) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (/json/i.test(r.headers.get('content-type') || '') && !/\.json(\?|$)/i.test(url)) { const j = await r.json().catch(() => null); throw new Error('scrape-fetch: ' + ((j && j.error) || 'gagal')); }
  return r;
}
async function mdFetchCdn(url) {
  try { const r = await fetch(url, { cache: 'no-store' }); if (r.ok) return r; } catch (e) { /* CORS: coba jembatan */ }
  const via = mdViaEdge(url);
  if (via) { try { const r = await fetch(via, { cache: 'no-store' }); if (r.ok) return r; } catch (e) { /* lanjut */ } }
  if (/^https:\/\/cdn\.zass\.in\//.test(url)) return mdViaScrape(url);
  throw new Error('fetch');
}
async function mdAmbil(url, total, mime, onP) {
  const res = await mdFetchCdn(url);
  const len = +res.headers.get('content-length') || total || 0;
  if (!res.body || !res.body.getReader) return res.blob();
  const rd = res.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onP(len ? Math.min(1, n / len) : 0, n); }
  return new Blob(parts, { type: mime });
}

/* ---------- tampilan ---------- */
function viewDown() {
  document.title = 'MochiDown – MochiLyn';
  MD.tok++; MD.info = null; MD.busy = false; MD.url = ''; MD.st = null; MD.own = null; MD.ownBuilt = false; MD.rec = null;
  MD.simpan = mdLS('md:simpan') === 'cdn' ? 'cdn' : 'browser';
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>MochiDown</h1>
  <p class="note md-intro">Unduh video atau audio dari link (YouTube, TikTok, Instagram, Facebook, X, dan ratusan situs lain lewat yt-dlp). Simpan di browser kamu atau di CDN Zass.</p>
  <section class="notice wa-card">
    <div id="mdSt" class="wa-badge"><i></i><span>Memeriksa bot…</span></div><p class="hint md-stinfo" id="mdStInfo"></p>
    <form id="mdForm" class="md-form" autocomplete="off">
      <label class="fld">Link video / audio<input id="mdUrl" type="text" inputmode="url" autocapitalize="none" spellcheck="false" maxlength="600" placeholder="https://…" required></label>
      <div class="row wa-row"><button class="btn" id="mdCek">Cek link</button><button type="button" class="mini" id="mdPaste">Tempel</button></div>
    </form>
    <p id="mdMsg" class="hint" aria-live="polite"></p>
    <div id="mdPrev"></div><div id="mdProg"></div><div id="mdOut"></div>
  </section>
  <section class="notice wa-card"><h2>Riwayat (browser ini)</h2><div id="mdHist"><p class="hint">Memuat…</p></div></section>
  <div id="mdOwn"></div>`;
  $('#mdForm').onsubmit = mdCekLink;
  $('#mdPaste').onclick = async () => { try { const t = await navigator.clipboard.readText(); if (t) $('#mdUrl').value = t.trim(); } catch (e) { mdMsg('Browser tidak mengizinkan membaca clipboard. Tempel manual.', true); } };
  mdHist();
  mdStLoop(MD.tok);
  if (typeof isOwner === 'function' && isOwner()) mdOwnInit();
  const j = mdJobAmbil(), my = MD.tok;
  if (j && (isOwner() || chat)) { MD.busy = true; mdBusyUi(true); mdIkuti(j, my).finally(() => { if (my === MD.tok) { MD.busy = false; mdBusyUi(false); } }); }
}

async function mdStLoop(my) {
  if (my !== MD.tok || !mdAktif()) return;
  try { MD.st = await rpc('md_status', { p_token: tokenNow() }); if (my === MD.tok) mdPaintSt(); }
  catch (e) { const el = $('#mdSt'); if (el && my === MD.tok) { el.className = 'wa-badge'; el.innerHTML = '<i></i><span>' + esc(mdNet(e)) + '</span>'; } }
  setTimeout(() => mdStLoop(my), document.hidden ? 30000 : 12000);
}
function mdPaintSt() {
  const s = MD.st, el = $('#mdSt'); if (!s || !el) return;
  let cls = '', t;
  if (!s.siap) t = 'MochiDown belum disambungkan ke panel (Owner: buat token bot).';
  else if (!s.aktif && !s.owner) t = 'MochiDown sedang ditutup oleh Owner.';
  else if (!s.bot_online) t = 'Bot panel offline. Coba lagi nanti.';
  else { cls = 'wa-ok'; t = 'Bot online'; }
  el.className = 'wa-badge ' + cls; el.innerHTML = '<i></i><span>' + esc(t) + '</span>';
  const info = [];
  if (!s.masuk) info.push('Belum masuk akun Chat.');
  else if (s.owner) info.push('Owner: tanpa batas jatah.');
  else if (s.harian > 0) info.push(`Jatah unduhan hari ini: ${Math.max(0, s.harian - s.terpakai)} dari ${s.harian}.`);
  else info.push('Tanpa batas jatah harian.');
  info.push(`Maks ${s.maks_menit} menit · ${s.maks_mb} MB.`);
  if (s.ytdlp) info.push('yt-dlp ' + s.ytdlp);
  $('#mdStInfo').textContent = info.join(' · ');
  if (MD.info) mdPrevNote();
}
function mdBusyUi(b) {
  const c = $('#mdCek'); if (c) { c.disabled = b; c.textContent = b ? 'Memproses…' : 'Cek link'; }
  const g = $('#mdGo'); if (g) g.disabled = b;
}

/* ---------- pratinjau video (sebelum unduh) ---------- */
const MD_EMBED = /^https:\/\/(www\.youtube-nocookie\.com\/embed\/[\w-]{11}|player\.vimeo\.com\/video\/\d+|www\.dailymotion\.com\/embed\/video\/\w+)$/;
function mdPvSrc(i) {
  /* v201: SEMUA link dibuatkan klip pratinjau di CDN Zass (30 detik pertama). Embed / URL langsung hanya cadangan kalau klip gagal dibuat. */
  const o = { klip: true };
  if (i.embed && MD_EMBED.test(i.embed)) o.embed = i.embed;
  else if (i.pratinjau && /^https:\/\/[^\s"'<>]{8,1500}$/.test(i.pratinjau)) o.video = i.pratinjau;
  return o;
}
const mdPvCache = {};
function mdPvTutup() { const el = $('#mdPlayer'); if (!el) return; const v = el.querySelector('video'); if (v) { try { v.pause(); } catch (e) { /* abaikan */ } } el.innerHTML = ''; MD.pvJob = 0; MD.pvTok = (MD.pvTok || 0) + 1; }
function mdPutarPv(pv) {
  const el = $('#mdPlayer'); if (!el) return;
  const tutup = '<button type="button" class="mini" id="mdPvX">✕ Tutup pratinjau</button>';
  MD.pvTok = (MD.pvTok || 0) + 1; const my = MD.pvTok;
  const klipUrl = mdPvCache[MD.url];
  if (klipUrl) return mdPvVideo(klipUrl, my);                       // klip CDN Zass sudah siap
  const job = mdPvJob[MD.url];
  if (job && job.st === 'jalan') return mdPvKlip(my);                // klip sedang dibuat: tampilkan progres, otomatis main kalau selesai
  if (pv.embed) {   // klip belum ada / gagal: pakai pemutar resmi sebagai cadangan
    el.innerHTML = `<div class="md-embed"><iframe src="${esc(pv.embed)}${pv.embed.includes('youtube') ? '?autoplay=1&rel=0&playsinline=1' : '?autoplay=1'}" title="Pratinjau" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"></iframe></div>${tutup}`;
    $('#mdPvX').onclick = mdPvTutup; return;
  }
  if (pv.video) {
    // coba URL langsung dulu; kalau ditolak situs / tidak mulai dalam 7 detik, otomatis beralih ke klip dari bot
    el.innerHTML = `<video class="md-vid" controls autoplay playsinline preload="metadata" referrerpolicy="no-referrer" src="${esc(pv.video)}"></video><p class="hint" id="mdPvMsg">Memuat pratinjau…</p>${tutup}`;
    $('#mdPvX').onclick = mdPvTutup;
    const v = el.querySelector('video'); let ok = false;
    const alih = () => { if (ok || my !== MD.pvTok) return; ok = true; mdPvKlip(my); };
    v.addEventListener('loadeddata', () => { if (ok) return; ok = true; const m = $('#mdPvMsg'); if (m) m.textContent = ''; }, { once: true });
    v.onerror = alih; setTimeout(() => { if (!ok && v.readyState < 2) alih(); }, 7000);
    return;
  }
  mdPvKlip(my);
}
function mdPvVideo(url, my) {
  const el = $('#mdPlayer'); if (!el || my !== MD.pvTok) return;
  el.innerHTML = `<video class="md-vid" controls autoplay playsinline preload="metadata" src="${esc(url)}"></video><p class="hint" id="mdPvMsg">Pratinjau: 30 detik pertama.</p><button type="button" class="mini" id="mdPvX">✕ Tutup pratinjau</button>`;
  $('#mdPvX').onclick = mdPvTutup;
  el.querySelector('video').onerror = () => { const m = $('#mdPvMsg'); if (m) m.textContent = 'Pratinjau tidak bisa diputar di browser ini. Langsung unduh saja.'; };
}
/* Klip pratinjau dibuat bot SEKARANG JUGA setelah "Cek link" untuk SEMUA link (di latar belakang, diunggah ke CDN Zass), jadi ▶ langsung main. Satu pekerjaan per link. */
const mdPvJob = {};
function mdPvMulai(url) {
  let o = mdPvJob[url]; if (o && o.st !== 'gagal') return o;
  o = mdPvJob[url] = { st: 'jalan', id: 0, persen: 3, pesan: 'Mengirim ke bot…', url: '', ui: null, t0: Date.now() };
  const ping = () => { try { o.ui && o.ui(); } catch (e) { /* halaman berganti */ } try { mdPvLabel(); } catch (e) { /* abaikan */ } };
  (async () => {
    try {
      const r = await rpc('md_kirim', { p_token: tokenNow(), p_jenis: 'pratinjau', p_url: url, p_opsi: {}, p_simpan: 'browser' });
      if (r.error) { o.st = 'gagal'; o.pesan = mdErr(r); return; }
      o.id = r.id;
      const j = await mdTunggu(r.id, x => {
        o.persen = Math.max(3, Math.min(100, +x.persen || 0));
        o.pesan = x.status === 'baru' ? (x.bot_online ? `Antre ke-${x.posisi || 1}…` : 'Bot panel offline, menunggu…') : (x.pesan || 'Menyiapkan pratinjau…');
        ping();
      });
      if (!j) { o.st = 'gagal'; o.pesan = 'Dihentikan.'; return; }
      if (j.status === 'selesai' && (!j.hasil || !j.hasil.url)) { o.st = 'gagal'; o.pesan = 'Bot panel belum diperbarui (masih versi lama, belum mengerti pratinjau). Ganti mochidown-bot/index.js dengan versi terbaru lalu restart panel. Unduh tetap bisa.'; return; }
      if (j.status !== 'selesai') { o.st = 'gagal'; o.pesan = j.status === 'batal' ? 'Dibatalkan.' : (j.pesan || 'Pratinjau gagal. Langsung unduh saja.'); return; }
      o.st = 'ok'; o.url = j.hasil.url; mdPvCache[url] = o.url;
    } catch (e) { o.st = 'gagal'; o.pesan = mdNet(e); }
    finally { ping(); }
  })();
  return o;
}
function mdPvLabel() {
  const l = $('#mdPvSt'); if (!l || !MD.url) return; const o = mdPvJob[MD.url];
  l.textContent = !o ? '' : o.st === 'ok' ? '✓ Pratinjau siap, tekan ▶' : o.st === 'jalan' ? `Menyiapkan pratinjau… ${Math.round(o.persen)}% · ${Math.round((Date.now() - o.t0) / 1000)} dtk${Date.now() - o.t0 > 150000 ? ' (lama; kalau tak selesai, langsung unduh saja)' : ''}` : '';
}
async function mdPvKlip(my) {
  const el = $('#mdPlayer'); if (!el || my !== MD.pvTok) return;
  if (!isOwner() && !chat) { el.innerHTML = ''; return needLogin('Masuk atau daftar dulu untuk memakai MochiDown.'); }
  const o = mdPvMulai(MD.url);
  el.innerHTML = `<div class="md-prog"><b>Pratinjau</b><div class="md-bar"><span id="mdPvBar" style="width:3%"></span></div><p class="hint" id="mdPvT">Mengirim ke bot…</p><button type="button" class="mini" id="mdPvX">✕ Batal</button></div>`;
  $('#mdPvX').onclick = () => { if (o.id && o.st === 'jalan') { rpc('md_batal', { p_token: tokenNow(), p_id: o.id }).catch(() => {}); } mdPvTutup(); };
  const gambar = () => {
    if (my !== MD.pvTok) { o.ui = null; return; }
    if (o.st === 'ok') { o.ui = null; return mdPvVideo(o.url, my); }
    const b = $('#mdPvBar'); if (b) b.style.width = o.persen + '%';
    const t = $('#mdPvT'); if (t) { const d = Math.round((Date.now() - o.t0) / 1000); t.textContent = o.st === 'gagal' ? o.pesan : `${o.pesan} (${d} dtk)${d > 150 ? ' — lama sekali. Cek log di Pengaturan Owner, atau langsung unduh saja.' : ''}`; }
  };
  o.ui = gambar; gambar();
}

/* ---------- pekerjaan: kirim & tunggu ---------- */
async function mdTunggu(id, onTick) {
  const my = MD.tok, t0 = Date.now(); let gagalNet = 0;
  for (;;) {
    if (my !== MD.tok || !mdAktif()) return null;
    let r;
    try { r = await rpc('md_cek', { p_token: tokenNow(), p_id: id }); gagalNet = 0; }
    catch (e) { gagalNet++; if (gagalNet > 40) return { status: 'gagal', pesan: 'Koneksi terputus terlalu lama. Buka MochiDown lagi untuk melihat hasilnya.' }; await mdWait(2500); continue; }
    if (r.error) return { status: 'gagal', pesan: r.error === 'tidak_ada' ? 'Pekerjaan tidak ditemukan (sudah kedaluwarsa).' : (MD_ERR[r.error] || r.error) };
    try { onTick(r); } catch (e) { /* tampilan berubah halaman */ }
    if (r.status === 'selesai' || r.status === 'gagal' || r.status === 'batal') return r;
    if (Date.now() - t0 > 4 * 3600000) return { status: 'gagal', pesan: 'Terlalu lama.' };
    await mdWait(r.jenis === 'unduh' ? 1200 : 1000);
  }
}
async function mdCekLink(e) {
  e.preventDefault(); if (MD.busy) return;
  const m = $('#mdUrl').value.match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return mdMsg('Tempel link yang diawali https://', true);
  if (!isOwner() && !chat) return needLogin('Masuk atau daftar dulu untuk memakai MochiDown.');
  const my = MD.tok; MD.url = m[0]; $('#mdUrl').value = MD.url; MD.info = null;
  MD.busy = true; mdBusyUi(true); $('#mdPrev').innerHTML = ''; $('#mdOut').innerHTML = ''; mdMsg('Mengirim ke bot…');
  try {
    const r = await rpc('md_kirim', { p_token: tokenNow(), p_jenis: 'info', p_url: MD.url, p_opsi: {}, p_simpan: MD.simpan });
    if (r.error) return mdMsg(mdErr(r), true);
    const j = await mdTunggu(r.id, x => mdMsg(x.status === 'baru' ? (x.bot_online ? `Antre ke-${x.posisi || 1}…` : 'Bot panel offline, menunggu…') : 'Bot membaca info link…'));
    if (!j || my !== MD.tok) return;
    if (j.status !== 'selesai' || !j.hasil) return mdMsg(j.pesan || 'Gagal membaca link.', true);
    MD.info = j.hasil; mdMsg(''); mdRenderPrev();
  } catch (x) { mdMsg(mdNet(x), true); }
  finally { if (my === MD.tok) { MD.busy = false; mdBusyUi(false); } }
}

function mdRenderPrev() {
  const i = MD.info, s = MD.st || {}; if (!i || !$('#mdPrev')) return;
  MD.tipe = i.ada_video ? 'video' : 'audio';
  const meta = [i.pengunggah, i.situs, i.durasi ? mdDur(i.durasi) : ''].filter(Boolean).join(' · ');
  const img = i.thumb ? `<img src="${esc(i.thumb)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : '';
  const pv = mdPvSrc(i);
  $('#mdPrev').innerHTML = `<div id="mdPlayer"></div><div class="md-prev">${pv ? `<button type="button" class="md-pv" id="mdPv" aria-label="Putar pratinjau video">${img}<span class="md-play">▶</span></button>` : img}<div><b class="md-judul">${esc(i.judul)}</b><small>${esc(meta)}</small><small id="mdPvSt" class="md-pvst"></small></div></div>
    <div class="md-grp"><span class="md-lbl">Jenis</span><div class="up-seg md-seg" id="mdTipe"><button type="button" class="mini" data-v="video"${i.ada_video ? '' : ' disabled'}>🎬 Video</button><button type="button" class="mini" data-v="audio">🎵 Audio</button></div></div>
    <div class="md-grp"><span class="md-lbl" id="mdLblK">Kualitas</span><div class="up-seg md-seg" id="mdOpts"></div></div>
    <div class="md-grp"><span class="md-lbl">Simpan di</span><div class="up-seg md-seg" id="mdSim"><button type="button" class="mini" data-v="browser">📱 Browser saya</button><button type="button" class="mini" data-v="cdn">☁ CDN Zass</button></div><p class="hint" id="mdSimHint"></p></div>
    <p class="err" id="mdWarn" role="alert"></p>
    <button type="button" class="btn" id="mdGo">⬇ Unduh</button>`;
  if (pv) $('#mdPv').onclick = () => mdPutarPv(pv);
  if (pv && pv.klip && i.ada_video && (isOwner() || chat) && !(MD.st && MD.st.bot_online === false)) { mdPvMulai(MD.url); }   // v201: selalu, untuk semua link
  mdPvLabel();
  $('#mdTipe').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b || b.disabled) return; MD.tipe = b.dataset.v; MD.pil = null; mdPaintOpts(); };
  $('#mdOpts').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b || b.disabled) return; MD.pil = b.dataset.k; mdPaintOpts(); };
  $('#mdSim').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; MD.simpan = b.dataset.v; mdLS('md:simpan', MD.simpan); mdPaintOpts(); };
  $('#mdGo').onclick = mdUnduh;
  mdPaintOpts();
}
function mdPaintOpts() {
  const i = MD.info, s = MD.st || {}; if (!i) return;
  const maks = +s.maks_mb || 200;
  document.querySelectorAll('#mdTipe button').forEach(b => b.classList.toggle('on', b.dataset.v === MD.tipe));
  document.querySelectorAll('#mdSim button').forEach(b => b.classList.toggle('on', b.dataset.v === MD.simpan));
  let h = '';
  if (MD.tipe === 'video') {
    if (!MD.pil) { const pil = i.video.find(v => v.h <= 1080 && (!v.mb || v.mb <= maks)) || i.video.find(v => !v.mb || v.mb <= maks) || i.video[0]; MD.pil = pil ? String(pil.h) : null; }
    h = i.video.map(v => `<button type="button" class="mini${String(v.h) === MD.pil ? ' on' : ''}" data-k="${v.h}"${v.mb && v.mb > maks ? ' disabled title="Lebih dari batas ukuran"' : ''}>${v.h ? v.h + 'p' : 'Terbaik'}${v.mb ? ' · ~' + v.mb + ' MB' : ''}</button>`).join('');
    $('#mdLblK').textContent = 'Kualitas video';
  } else {
    if (!MD.pil || !i.audio.some(a => a.fmt === MD.pil)) MD.pil = i.audio[0].fmt;
    h = i.audio.map(a => `<button type="button" class="mini${a.fmt === MD.pil ? ' on' : ''}" data-k="${esc(a.fmt)}">${esc(a.label)}</button>`).join('');
    $('#mdLblK').textContent = 'Format audio';
  }
  $('#mdOpts').innerHTML = h;
  mdPrevNote();
}
function mdPrevNote() {
  const i = MD.info, s = MD.st || {}; if (!i || !$('#mdSimHint')) return;
  const cdnMax = +s.cdn_maks_mb || 50, v = MD.tipe === 'video' ? i.video.find(x => String(x.h) === MD.pil) : null;
  let t;
  const lewatBatas = v && v.mb > cdnMax ? (s.publik ? ' Perkiraan ukuran melebihi batas CDN, otomatis lewat server panel.' : ' Perkiraan ukuran melebihi batas CDN, mungkin gagal.') : '';
  if (MD.simpan === 'cdn') t = `Link permanen di cdn.zass.in (maks ${cdnMax} MB).` + lewatBatas;
  else t = 'Lewat CDN Zass sebagai perantara, lalu disalin ke riwayat browser ini.' + lewatBatas;
  $('#mdSimHint').textContent = t;
  let w = '';
  if (s.maks_menit && i.durasi > s.maks_menit * 60) w = `Durasi ${mdDur(i.durasi)} melebihi batas ${s.maks_menit} menit.`;
  else if (s.siap && !s.bot_online) w = 'Bot panel sedang offline.';
  else if (s.aktif === false && !s.owner) w = 'MochiDown sedang ditutup oleh Owner.';
  $('#mdWarn').textContent = w; const g = $('#mdGo'); if (g) g.disabled = !!w || MD.busy;
}

async function mdUnduh() {
  if (MD.busy || !MD.info) return;
  if (!isOwner() && !chat) return needLogin('Masuk atau daftar dulu untuk memakai MochiDown.');
  const i = MD.info, audio = MD.tipe === 'audio';
  const opsi = audio ? { tipe: 'audio', fmt: MD.pil, judul: i.judul } : { tipe: 'video', h: +MD.pil || 0, judul: i.judul };
  const label = audio ? ((i.audio.find(a => a.fmt === MD.pil) || {}).label || 'Audio').replace(/ \(.*\)/, '') : (+MD.pil ? MD.pil + 'p' : 'Terbaik');
  const my = MD.tok; MD.busy = true; mdBusyUi(true); mdMsg('Mengirim ke bot…'); $('#mdOut').innerHTML = '';
  try {
    /* v203: ke bot selalu 'cdn' (file lewat CDN Zass); pilihan "Browser saya" tetap dipegang website (job.simpan) yang lalu menyalin file dari CDN ke browser */
    const r = await rpc('md_kirim', { p_token: tokenNow(), p_jenis: 'unduh', p_url: MD.url, p_opsi: opsi, p_simpan: 'cdn' });
    if (r.error) { mdMsg(mdErr(r), true); return; }
    const job = { id: r.id, tipe: audio ? 'audio' : 'video', simpan: MD.simpan, judul: i.judul, label, url: MD.url, t: Date.now() };
    mdLS('md:job', JSON.stringify(job)); mdMsg('');
    const top0 = mdTop('#mdGo');
    $('#mdPrev').innerHTML = '';
    const ikut = mdIkuti(job, my);   // kotak proses langsung digambar (sebelum await pertama)
    mdPulih(top0, '#mdProg');
    await ikut;
  } catch (x) { mdMsg(mdNet(x), true); }
  finally { if (my === MD.tok) { MD.busy = false; mdBusyUi(false); } }
}
function mdJobAmbil() { try { const j = JSON.parse(mdLS('md:job') || 'null'); if (j && j.id && Date.now() - (j.t || 0) < 4 * 3600000) return j; } catch (e) { /* abaikan */ } mdLS('md:job', null); return null; }

async function mdIkuti(job, my) {
  const box = $('#mdProg'); if (!box) return;
  box.innerHTML = `<div class="md-prog"><b class="md-judul">${esc(job.judul)}</b><div class="md-bar"><span id="mdBar" style="width:2%"></span></div><p class="hint" id="mdProgT">Menunggu bot…</p><button type="button" class="mini danger" id="mdBatal">Batalkan</button></div>`;
  $('#mdBatal').onclick = async () => { try { await rpc('md_batal', { p_token: tokenNow(), p_id: job.id }); const t = $('#mdProgT'); if (t) t.textContent = 'Membatalkan…'; } catch (e) { mdMsg(mdNet(e), true); } };
  const j = await mdTunggu(job.id, x => {
    const bar = $('#mdBar'), t = $('#mdProgT'); if (!bar || !t) return;
    if (x.status === 'baru') { bar.style.width = '2%'; t.textContent = x.bot_online ? `Antre ke-${x.posisi || 1}…` : 'Bot panel offline, menunggu…'; }
    else { bar.style.width = Math.max(3, Math.min(100, +x.persen || 0)) + '%'; t.textContent = (x.pesan || 'Memproses…') + (x.persen && !/%/.test(x.pesan || '') ? ` (${Math.round(x.persen)}%)` : ''); }
  });
  if (!j || my !== MD.tok) return;
  if (j.status !== 'selesai' || !j.hasil) { box.innerHTML = ''; mdLS('md:job', null); return mdMsg(j.status === 'batal' ? 'Dibatalkan.' : (j.pesan || 'Unduhan gagal.'), true); }
  await mdTerima(job, j.hasil, my);
}

/* ---------- terima hasil: simpan ke browser / CDN ---------- */
async function mdTerima(job, h, my) {
  const box = $('#mdProg'), mime = MD_MIME[h.ext] || 'application/octet-stream';
  const rec = { nama: h.nama, ext: h.ext, tipe: job.tipe, judul: job.judul, label: job.label, size: h.ukuran, waktu: Date.now(), mode: h.mode === 'cdn' ? 'cdn' : 'browser', cdn: h.mode === 'cdn' ? h.url : '', blob: null, asal: job.url };
  let note = '';
  if (h.mode === 'browser' || job.simpan === 'browser') {
    const t = $('#mdProgT'), bar = $('#mdBar'); if (t) t.textContent = 'Menyimpan ke browser…';
    try {
      rec.blob = await mdAmbil(h.url, h.ukuran, mime, (p, n) => { const b2 = $('#mdBar'), t2 = $('#mdProgT'); if (b2) b2.style.width = (p ? Math.round(p * 100) : 50) + '%'; if (t2) t2.textContent = `Menyimpan ke browser… ${mdMB(n)}${p ? ' (' + Math.round(p * 100) + '%)' : ''}`; });
      rec.mode = 'browser';
    } catch (e) {
      if (my !== MD.tok) return;
      if (h.mode === 'browser') {
        box.innerHTML = `<p class="err">Tidak bisa mengambil file dari server panel (file besar di atas batas CDN; alamat https panel / MD_PUBLIC_URL belum benar atau file sudah kedaluwarsa). Coba lagi, atau turunkan kualitas supaya ukurannya lewat CDN.</p><div class="row wa-row"><button type="button" class="mini" id="mdRetry">Coba lagi</button></div>`;
        $('#mdRetry').onclick = () => { box.innerHTML = '<div class="md-prog"><p class="hint" id="mdProgT">Mencoba lagi…</p><div class="md-bar"><span id="mdBar" style="width:2%"></span></div></div>'; mdTerima(job, h, my); };
        return;
      }
      rec.mode = 'cdn'; note = 'Browser tidak bisa menyalin file dari CDN (Owner: pasang fungsi md-dl di Supabase supaya bisa), jadi hanya link yang disimpan. Tombol Unduh membuka file.';
    }
  }
  if (h.mode === 'browser') rpc('md_ambil_ok', { p_token: tokenNow(), p_id: job.id }).catch(() => {});
  mdLS('md:job', null);
  try { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* abaikan */ } rec.id = await mdAdd(rec); }
  catch (e) { note = (note ? note + ' ' : '') + 'Tidak bisa menyimpan ke riwayat browser (penyimpanan penuh / dimatikan). Unduh sekarang.'; }
  if (my !== MD.tok) return;
  MD.rec = rec; const top1 = mdTop('#mdProg'); box.innerHTML = '';
  $('#mdOut').innerHTML = `<div class="md-done"><b>✓ Selesai</b><p class="md-nama"><code>${esc(rec.nama)}</code></p><p class="hint">${esc(mdMB(rec.size))} · ${rec.mode === 'cdn' ? 'CDN Zass' : 'Disimpan di browser ini' + (h.mode === 'cdn' ? ' (lewat CDN)' : '')}</p>
    <div class="rw-act"><button type="button" class="btn" data-a="dl">⬇ Unduh file</button><button type="button" class="mini" data-a="pl">▶ Pratinjau</button>${rec.cdn ? '<button type="button" class="mini" data-a="cp">Salin link</button>' : ''}</div><div class="md-pl" id="mdOutPl" hidden></div>${note ? `<p class="hint">${esc(note)}</p>` : ''}</div>`;
  mdPulih(top1, '#mdOut');
  $('#mdOut').onclick = async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    if (b.dataset.a === 'dl') mdUnduhRec(rec, b);
    else if (b.dataset.a === 'pl') {
      const pl = $('#mdOutPl'), old = pl.querySelector('video,audio');
      if (!pl.hidden) { if (old && old.dataset.u) URL.revokeObjectURL(old.dataset.u); pl.hidden = true; pl.innerHTML = ''; b.textContent = '▶ Pratinjau'; return; }
      const aud = rec.tipe === 'audio' || /^(mp3|m4a|opus|ogg|aac|wav|flac)$/.test(rec.ext), u = rec.blob ? URL.createObjectURL(rec.blob) : rec.cdn, tg = aud ? 'audio' : 'video';
      pl.innerHTML = `<${tg} controls autoplay playsinline preload="metadata" src="${esc(u)}"${rec.blob ? ` data-u="${esc(u)}"` : ''}></${tg}>`; pl.hidden = false; b.textContent = '■ Tutup pratinjau';
    }
    else if (b.dataset.a === 'cp') { try { await navigator.clipboard.writeText(rec.cdn); b.textContent = 'Tersalin ✓'; } catch (x) { prompt('Salin link:', rec.cdn); } }
  };
  mdHist();
}

/* ---------- riwayat ---------- */
async function mdHist() {
  const el = $('#mdHist'); if (!el) return;
  let list = [];
  try { list = await mdList(); } catch (e) { el.innerHTML = '<p class="hint">Riwayat tidak bisa dibuka (penyimpanan browser dimatikan / mode pribadi).</p>'; return; }
  if (!list.length) { el.innerHTML = '<p class="hint">Belum ada riwayat.</p>'; return; }
  el.innerHTML = list.map(r => `<div class="rw-item md-item" data-id="${r.id}"><div class="md-info"><b>${esc(r.nama)}</b> <span class="rw-b ${r.mode === 'cdn' ? 'c' : 'b'}">${r.mode === 'cdn' ? 'CDN Zass' : 'Browser'}</span><br><small>${esc(new Date(r.waktu).toLocaleString('id-ID'))} · ${esc(mdMB(r.size || 0))}</small></div>
    <div class="rw-act"><button type="button" class="mini" data-a="pl">▶ Putar</button><button type="button" class="mini" data-a="dl">⬇ Unduh</button>${r.cdn ? '<button type="button" class="mini" data-a="cp">Salin link</button>' : ''}<button type="button" class="mini danger" data-a="del">Hapus</button></div><div class="md-pl" hidden></div></div>`).join('') +
    '<p class="hint">Riwayat tersimpan di browser ini. Yang bertanda "Browser" hilang kalau data / cache situs dihapus. Yang bertanda "CDN Zass" hanya menyimpan link; menghapus entri tidak menghapus file di CDN.</p>';
  el.onclick = async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const it = b.closest('.md-item'), id = +it.dataset.id;
    try {
      const r = await mdGet(id); if (!r) return;
      if (b.dataset.a === 'dl') await mdUnduhRec(r, b);
      else if (b.dataset.a === 'cp') { try { await navigator.clipboard.writeText(r.cdn); b.textContent = 'Tersalin ✓'; } catch (x) { prompt('Salin link:', r.cdn); } }
      else if (b.dataset.a === 'del') { if (await konfirm('Hapus dari riwayat?')) { await mdDel(id); mdHist(); } }
      else if (b.dataset.a === 'pl') {
        const pl = it.querySelector('.md-pl');
        if (!pl.hidden) { const old = pl.querySelector('video,audio'); if (old && old.dataset.u) URL.revokeObjectURL(old.dataset.u); pl.hidden = true; pl.innerHTML = ''; b.textContent = '▶ Putar'; return; }
        const aud = r.tipe === 'audio' || /^(mp3|m4a|opus|ogg|aac|wav|flac)$/.test(r.ext);
        const u = r.blob ? URL.createObjectURL(r.blob) : r.cdn;
        pl.innerHTML = `<${aud ? 'audio' : 'video'} controls playsinline preload="metadata" src="${esc(u)}"${r.blob ? ` data-u="${esc(u)}"` : ''}></${aud ? 'audio' : 'video'}>`; pl.hidden = false; b.textContent = '■ Tutup';
      }
    } catch (x) { kabar('Gagal: ' + ((x && x.message) || x)); }
  };
}

/* ---------- panel Owner ---------- */
function mdOwnMsg(t, bad) { const el = $('#mdOwnMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; clearTimeout(MD.msgT); if (t) MD.msgT = setTimeout(() => { const e = $('#mdOwnMsg'); if (e) e.textContent = ''; }, 8000); }
function mdOwnInit() {
  const box = $('#mdOwn'); if (!box) return;
  box.innerHTML = '<details class="notice wa-card md-own" id="mdOwnD"><summary><b>Pengaturan MochiDown (Owner)</b></summary><div id="mdOwnBody"><p class="hint">Memuat…</p></div></details>';
  $('#mdOwnD').addEventListener('toggle', () => { if ($('#mdOwnD').open) { MD.ownTok++; mdOwnLoop(MD.ownTok, MD.tok); } else MD.ownTok++; });
}
async function mdOwnLoop(my, page) {
  const d = $('#mdOwnD'); if (my !== MD.ownTok || page !== MD.tok || !mdAktif() || !d || !d.open || !isOwner()) return;
  await mdOwnPoll(page);
  setTimeout(() => mdOwnLoop(my, page), document.hidden ? 10000 : 3000);
}
async function mdOwnPoll(page) {
  try {
    const r = await rpc('md_owner_info', {});
    if (page !== MD.tok) return;
    if (r && r.error) { const b = $('#mdOwnBody'); if (b && !MD.ownBuilt) b.innerHTML = '<p class="err">' + esc(MD_ERR[r.error] || r.error) + '</p>'; return; }
    MD.own = r; if (!MD.ownBuilt) mdOwnBuild(); mdOwnPaint();
  } catch (e) { if (!MD.ownBuilt) { const b = $('#mdOwnBody'); if (b) b.innerHTML = '<p class="err">' + esc(mdNet(e)) + '</p>'; } else mdOwnMsg('Koneksi terputus, mencoba lagi…', true); }
}
function mdOwnBuild() {
  MD.ownBuilt = true; const c = MD.own.cfg;
  $('#mdOwnBody').innerHTML = `
  <div id="mdOwnSt"></div><p id="mdOwnMsg" class="hint" aria-live="polite"></p>
  <div class="row wa-row"><button type="button" class="mini" id="mdOwUp">Perbarui yt-dlp</button><button type="button" class="mini" id="mdOwRe">Restart bot</button><button type="button" class="mini danger" id="mdOwStop">Matikan</button></div>

  <h3 class="md-h3">Sambungkan panel</h3><div id="mdOwSetup"></div>

  <h3 class="md-h3">Batas & pengaturan</h3>
  <label class="wa-chk"><input type="checkbox" id="mdOwAktif"> MochiDown dibuka untuk semua akun (matikan = hanya Owner)</label>
  <div class="md-grid2">
    <label class="fld">Jatah unduhan / akun / 24 jam (0 = tanpa batas)<input id="mdOwHar" type="number" min="0" max="500" inputmode="numeric"></label>
    <label class="fld">Durasi maks (menit)<input id="mdOwMen" type="number" min="1" max="600" inputmode="numeric"></label>
    <label class="fld">Ukuran maks (MB)<input id="mdOwMb" type="number" min="5" max="2000" inputmode="numeric"></label>
    <label class="fld">Batas file ke CDN Zass (MB)<input id="mdOwCdn" type="number" min="1" max="2000" inputmode="numeric"></label>
    <label class="fld">File sementara di panel (menit)<input id="mdOwSim" type="number" min="5" max="1440" inputmode="numeric"></label>
  </div>
  <label class="fld">cookies.txt (opsional, untuk situs yang minta login / YouTube verifikasi bot)<textarea id="mdOwCookie" rows="3" autocomplete="off" placeholder="# Netscape HTTP Cookie File&#10;.youtube.com&#9;TRUE&#9;/&#9;TRUE&#9;…"></textarea></label>
  <p class="hint" id="mdOwCookieInfo"></p>
  <div class="row wa-row"><button type="button" class="btn" id="mdOwSave">Simpan</button><button type="button" class="mini danger" id="mdOwCookieDel">Hapus cookies</button></div>
  <p class="hint">Cookies diambil dari browser yang sudah login (ekstensi "Get cookies.txt LOCALLY"), format Netscape. Pakai akun cadangan. Disimpan di database, tidak pernah ditampilkan lagi.</p>

  <h3 class="md-h3">Antrean terbaru</h3><div id="mdOwAnt" class="md-ant"></div>
  <h3 class="md-h3">Log bot</h3><pre class="wa-log" id="mdOwLog" tabindex="0"></pre><button type="button" class="mini" id="mdOwLogClr">Bersihkan log</button>

  <details class="md-pandu"><summary><b>Panduan pasang di panel</b></summary><ol class="wa-steps">
    <li>Jalankan <code>mochidown-setup.sql</code> di Supabase (sekali, aman diulang).</li>
    <li>Tekan <b>Buat token bot</b> di atas, salin isi <code>.env</code>-nya.</li>
    <li>Panel: server Node.js 20. Upload SEMUA isi folder <code>mochidown-bot</code>, buat <code>.env</code> dan tempel isinya. Startup file <code>index.js</code>, lalu Start (pertama kali agak lama: npm install + unduh yt-dlp otomatis).</li>
    <li>Simpan di "Browser saya" otomatis lewat CDN Zass sebagai perantara (tidak perlu <code>MD_PUBLIC_URL</code>; kosongkan saja).</li>
    <li>Kalau YouTube meminta verifikasi bot, isi cookies.txt di atas lalu Simpan. Detail lengkap: <code>mochidown-bot/README.txt</code>.</li></ol></details>`;
  const fire = (aksi, ok) => async () => {
    mdOwnMsg('Mengirim perintah…');
    try { const r = await rpc('md_owner_aksi', { p_aksi: aksi }); if (r && r.error) return mdOwnMsg(MD_ERR[r.error] || r.error, true); mdOwnMsg(ok); mdOwnPoll(MD.tok); }
    catch (e) { mdOwnMsg(mdNet(e), true); }
  };
  $('#mdOwUp').onclick = fire('update', 'Perintah dikirim. Bot memperbarui yt-dlp (lihat log).');
  $('#mdOwRe').onclick = fire('restart', 'Bot restart. Tunggu sekitar setengah menit; di panel Pterodactyl pastikan auto-restart nyala.');
  $('#mdOwStop').onclick = async () => { if (await konfirm('Matikan bot MochiDown? Nyalakan lagi lewat panel Pterodactyl.', { ya: 'Matikan' })) fire('stop', 'Bot dimatikan.')(); };
  $('#mdOwAktif').checked = !!c.aktif; $('#mdOwHar').value = c.harian; $('#mdOwMen').value = c.maks_menit; $('#mdOwMb').value = c.maks_mb; $('#mdOwCdn').value = c.cdn_maks_mb; $('#mdOwSim').value = c.simpan_menit;
  $('#mdOwSave').onclick = async () => {
    try {
      const r = await rpc('md_owner_cfg', { p_aktif: $('#mdOwAktif').checked, p_harian: +$('#mdOwHar').value, p_menit: +$('#mdOwMen').value, p_mb: +$('#mdOwMb').value, p_cdn: +$('#mdOwCdn').value, p_simpan: +$('#mdOwSim').value, p_cookie: $('#mdOwCookie').value });
      if (r && r.error) return mdOwnMsg(MD_ERR[r.error] || r.error, true);
      $('#mdOwCookie').value = ''; mdOwnMsg('Disimpan. Bot memakainya dalam beberapa detik.'); mdOwnPoll(MD.tok);
    } catch (e) { mdOwnMsg(mdNet(e), true); }
  };
  $('#mdOwCookieDel').onclick = async () => { if (!(await konfirm('Hapus cookies dari database?'))) return; try { await rpc('md_owner_cookie_hapus', {}); mdOwnMsg('Cookies dihapus.'); mdOwnPoll(MD.tok); } catch (e) { mdOwnMsg(mdNet(e), true); } };
  $('#mdOwLogClr').onclick = async () => { try { await rpc('md_owner_log_hapus', {}); mdOwnPoll(MD.tok); } catch (e) { mdOwnMsg(mdNet(e), true); } };
}
/* Spek panel: awal (batas) · terpakai · sisa, diperbarui tiap beberapa detik bersama status bot */
function mdSpekBaris(nama, batas, pakai, satuan, extra) {
  if (!(batas > 0) || pakai == null) return `<div class="md-sp"><b>${nama}</b><small>belum ada data</small></div>`;
  const pk = Math.min(pakai, batas), sisa = Math.max(0, batas - pk), pct = Math.round(pk / batas * 100);
  const f = n => satuan === 'MB' ? (n >= 1024 ? (n / 1024).toFixed(2).replace('.', ',') + ' GB' : Math.round(n) + ' MB') : (Math.round(n * 10) / 10).toString().replace('.', ',') + '%';
  return `<div class="md-sp"><b>${nama}</b><div class="md-bar${pct >= 85 ? ' md-bar-r' : ''}"><span style="width:${Math.max(2, pct)}%"></span></div>
    <small>Awal ${f(batas)} · Terpakai ${f(pk)} (${pct}%) · Sisa ${f(sisa)}${extra ? ' · ' + extra : ''}</small></div>`;
}
function mdSpekHtml(sp) {
  sp = sp || {};
  return `<div class="md-spek"><h4>Spek panel (real time)</h4>
    ${mdSpekBaris('CPU', sp.cpu_batas, sp.cpu_pakai, '%', sp.cpu_inti ? sp.cpu_inti + ' inti di server' : '')}
    ${mdSpekBaris('RAM', sp.ram_total, sp.ram_pakai, 'MB')}
    ${mdSpekBaris('Disk', sp.disk_total, sp.disk_pakai, 'MB', sp.disk_sumber === 'du' ? 'dihitung dari folder panel' : '')}</div>`;
}
function mdOwnPaint() {
  const i = MD.own; if (!i || !$('#mdOwnSt')) return;
  const hidup = i.hb_umur != null && i.hb_umur < 30;
  const st = hidup ? (i.state === 'berhenti' ? 'Dimatikan dari website' : 'Online') : (i.token_set ? 'Offline (bot panel belum menyala)' : 'Token belum dibuat');
  $('#mdOwnSt').innerHTML = `<div class="wa-badge ${hidup && i.state !== 'berhenti' ? 'wa-ok' : ''}"><i></i><b>${esc(st)}</b></div>
    <div class="wa-grid"><span>yt-dlp</span><b>${esc(i.ytdlp || '-')}</b><span>ffmpeg</span><b>${i.ffmpeg ? 'ada (video HD + MP3 / M4A)' : 'tidak ada (format siap-putar saja)'}</b>
    <span>Simpan Browser</span><b>${i.publik ? 'lewat CDN Zass (server panel hanya untuk file di atas batas CDN)' : 'lewat CDN Zass'}</b>
    <span>Disk panel</span><b>${i.disk_bebas_mb != null && i.disk_bebas_mb >= 0 ? 'bebas ' + i.disk_bebas_mb + ' MB' : '-'}${i.files_mb ? ' · file sementara ' + i.files_mb + ' MB' : ''}</b>
    <span>Unduhan</span><b>${i.ok} berhasil · ${i.gagal} gagal</b><span>Bot</span><b>${esc(i.versi || '-')}</b></div>
    ${hidup ? mdSpekHtml(i.spek) : '<p class="hint">Spek tampil saat bot online.</p>'}`;
  $('#mdOwCookieInfo').textContent = i.cfg.ada_cookie ? 'Cookies tersimpan (kosongkan kolom ini = pakai yang lama).' : 'Belum ada cookies.';
  const sb = $('#mdOwSetup');
  if (sb && !sb.dataset.tok) sb.innerHTML = `<p class="hint">${i.token_set ? 'Token sudah dibuat.' : 'Belum ada token.'} Membuat token baru membuat token lama tidak berlaku.</p><button type="button" class="btn" id="mdTokBtn">Buat token bot</button><pre class="wa-log" id="mdEnv" hidden></pre>`;
  const tb = $('#mdTokBtn');
  if (tb && !tb.onclick) tb.onclick = async () => {
    try {
      const r = await rpc('md_owner_token', {}); if (r.error) return mdOwnMsg(MD_ERR[r.error] || r.error, true);
      sb.dataset.tok = '1'; const u = window.APP_CONFIG || {};
      const e = $('#mdEnv'); e.hidden = false; e.textContent = `SUPABASE_URL=${u.SUPABASE_URL}\nSUPABASE_KEY=${u.SUPABASE_ANON_KEY}\nMD_BOT_TOKEN=${r.token}`;
      mdOwnMsg('Token dibuat. Salin isi .env di bawah sekarang, hanya tampil sekali.');
    } catch (x) { mdOwnMsg(mdNet(x), true); }
  };
  $('#mdOwAnt').innerHTML = i.antri.length ? i.antri.map(a => `<div class="md-ar"><b>#${a.id} ${esc(a.jenis)}</b> <span class="rw-b ${a.status === 'selesai' ? 'c' : 'b'}">${esc(a.status)}</span> <small>${esc(a.akun)}${a.url ? ' · ' + esc(a.url) : ''}${a.pesan && a.status !== 'selesai' ? ' · ' + esc(a.pesan) : ''}</small></div>`).join('') : '<p class="hint">Belum ada unduhan.</p>';
  const log = $('#mdOwLog'), near = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.textContent = i.log.map(x => `${mdJam(x.waktu)} [${x.l}] ${x.t}`).join('\n') || 'Belum ada log.';
  if (near) log.scrollTop = log.scrollHeight;
}
