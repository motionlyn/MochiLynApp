const cfg = window.APP_CONFIG || {};
const useDb = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
const $ = s => document.querySelector(s);
const app = $('#app');
const SKEY = 'harga_owner_session';
const manual = {};
let cats = [];
let session = null;
let editing = null;

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const baseName = p => p.split('/').pop();
const lines = t => t.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
const isOwner = () => useDb && !!session;

// "2,5k" -> 2500, "28k" -> 28000, "28.000" -> 28000, "Rp 3500" -> 3500
function toRupiah(s) {
  s = String(s).toLowerCase().replace(/rp\.?/g, '').trim();
  const m = s.match(/^([\d.,]+)\s*(k|rb|ribu|jt|juta)?$/);
  if (!m) return null;
  let n = m[1];
  if (m[2]) n = parseFloat(n.replace(',', '.')) * ((m[2] === 'jt' || m[2] === 'juta') ? 1e6 : 1e3);
  else n = parseInt(n.replace(/[.,]/g, ''), 10);
  return isNaN(n) ? null : Math.round(n);
}
const priceText = raw => { const n = toRupiah(raw); return n === null ? raw : 'Rp ' + n.toLocaleString('id-ID'); };
// v115: stiker harga + tombol "+" kecil di dalam stiker (troli.js)
const stickerHtml = (i, p) => { const n = toRupiah(p.raw); return `<div class="sticker${n !== null && n > 0 ? ' has-cart' : ''}"><b>${esc(priceText(p.raw))}</b><span>${esc(p.label)}</span>${n !== null && n > 0 ? `<button type="button" class="cart-add" data-cn="${esc(i.name)}" data-cl="${esc(p.label)}" data-cp="${n}" aria-label="Tambah ${esc(i.name)} ${esc(p.label)} ke troli"></button>` : ''}</div>`; };

/* ---------- Supabase (REST, tanpa library) ---------- */
function setSession(d) {
  session = d ? { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600) } : null;
  try { session ? localStorage.setItem(SKEY, JSON.stringify(session)) : localStorage.removeItem(SKEY); } catch (e) {}
  updateHeader();
}
function loadSession() { try { session = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { session = null; } }

async function getToken() {
  if (!session) return null;
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  try {
    const r = await fetch(cfg.SUPABASE_URL + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!r.ok) throw new Error();
    setSession(await r.json());
    return session.access_token;
  } catch (e) { setSession(null); if (cats.length) route(); return null; }
}

async function api(path, opt = {}) {
  const token = await getToken();
  const r = await fetch(cfg.SUPABASE_URL + path, {
    method: opt.method || 'GET',
    headers: Object.assign({ apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, opt.headers || {}, token ? { Authorization: 'Bearer ' + token } : {}),
    body: opt.body ? JSON.stringify(opt.body) : undefined
  });
  const t = await r.text();
  if (!r.ok) throw new Error(t || r.status);
  return t ? JSON.parse(t) : null;
}

async function loadDb() {
  const [k, s, b] = await Promise.all([
    api('/rest/v1/kategori?select=*&order=urutan,id'),
    api('/rest/v1/sub_kategori?select=*&order=urutan,id'),
    api('/rest/v1/barang?select=*&order=urutan,id')
  ]);
  cats = k.map(c => ({
    id: c.id, name: c.nama, order: c.urutan, image: c.gambar || null,
    subs: s.filter(x => x.kategori_id === c.id).map(x => ({
      id: x.id, name: x.nama, image: x.gambar || null,
      items: b.filter(i => i.sub_id === x.id).map(i => ({
        id: i.id, name: i.nama, order: i.urutan, image: i.gambar || null,
        prices: (i.harga || []).map(p => ({ label: p.label, raw: p.harga }))
      }))
    }))
  }));
}

/* ---------- Mode txt (cadangan kalau Supabase belum diisi) ---------- */
async function loadText(path) {
  const key = baseName(path);
  if (key in manual) return manual[key];
  const r = await fetch(path + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('Gagal membaca ' + path);
  return r.text();
}
function parseMenu(text) {
  const out = []; let cur = null;
  for (const l of lines(text)) {
    const m = l.match(/^\[(.+)\]$/);
    if (m) { cur = { name: m[1].trim(), subs: [] }; out.push(cur); continue; }
    if (!cur) continue;
    const [name, file] = l.split('|').map(x => x.trim());
    if (name && file) cur.subs.push({ name, file, items: [] });
  }
  return out;
}
function parseItems(text) {
  return lines(text).map(l => {
    const [name, ...rest] = l.split('|').map(x => x.trim());
    const prices = rest.map(p => {
      const i = p.indexOf('=');
      if (i >= 0) return { label: p.slice(0, i).trim(), raw: p.slice(i + 1).trim() };
      const m = p.match(/^(.*?)\s+([\d.,]+\s*(?:k|rb|ribu|jt|juta)?)$/i); // "1 batang 2k"
      return m ? { label: m[1].trim(), raw: m[2].trim() } : null;
    }).filter(Boolean);
    return { name, prices };
  }).filter(i => i.name);
}
async function loadTxt() {
  cats = parseMenu(await loadText('data/menu.txt'));
  await Promise.all(cats.flatMap(c => c.subs).map(async s => {
    try { s.items = parseItems(await loadText(s.file)); } catch (e) { s.error = true; }
  }));
}

let dataP = null;
function ensureData() {
  if (!dataP) dataP = (useDb ? loadDb() : loadTxt()).catch(e => { dataP = null; throw e; });
  return dataP;
}
function init() {
  loadSession(); updateHeader();
  routeDepth = hashDepth(location.hash);
  routeAnim();
  if (typeof musikInit === 'function') musikInit();
}
function showDbError() {
  app.innerHTML = `<section class="notice"><h2>Data belum bisa diambil</h2><p>Cek SUPABASE_URL dan SUPABASE_ANON_KEY di config.js, dan pastikan supabase-setup.sql sudah dijalankan.</p></section>`;
}
function showFallback() {
  app.innerHTML = `<section class="notice"><h2>File data belum bisa dibaca</h2>
    <p>Buka halaman ini lewat hosting (misalnya ByetHost) atau server lokal. Untuk mencoba sekarang, pilih semua file .txt dari folder <b>data</b>, termasuk menu.txt.</p>
    <label class="btn">Pilih file .txt<input type="file" id="pick" accept=".txt,text/plain" multiple hidden></label></section>`;
  $('#pick').onchange = async e => {
    for (const f of e.target.files) manual[f.name] = await f.text();
    dataP = null; cats = []; route();
  };
}

/* ---------- Tampilan ---------- */
function updateHeader() {
  $('#ownerBtn').textContent = isOwner() ? 'Keluar' : 'Owner';
  $('#ownerTag').hidden = !isOwner();
  if (typeof saldoRender === 'function') saldoRender();
  if (typeof mzOwnerSync === 'function') mzOwnerSync();
}

// #games, #games/ludo, #games/ludo/KODE, #games/rpg -> lihat games.js
// #  -> Home pilihan | #harga -> kategori Harga Barang | #k0, #k0-s1 -> isi kategori
async function route() {
  const h = location.hash;
  { const tk = typeof hmCek === 'function' ? hmCek(h) : null; if (tk) { if (typeof gamesStop === 'function') gamesStop(); $('#chatBtn').hidden = true; return hmTutupView(tk); } } // v63: menu ditutup Owner
  if (typeof gamesStop === 'function') gamesStop();
  document.body.classList.remove('embed-on');
  // layar penuh Chat Global / Chat Pribadi: tutup kalau pengguna pindah halaman (mis. tombol Kembali)
  const cd = $('#chatDlg'); if (h !== '#globalchat' && cd.open) cd.close();
  const dd = document.getElementById('dmDlg'); if (h !== '#dm' && dd && dd.open) dd.close();
  if (h === '#globalchat') { $('#chatBtn').hidden = true; return viewFsPage('Chat Global', 'Chat Global terbuka layar penuh. Kalau tertutup, tekan tombol di bawah.', () => openChat()); }
  if (h === '#dm') { $('#chatBtn').hidden = true; return viewFsPage('Chat Pribadi', 'Chat Pribadi terbuka layar penuh. Kalau tertutup, tekan tombol di bawah.', () => { if (typeof dmOpenFs === 'function') dmOpenFs(); }); }
  if (h === '#efisien') { $('#chatBtn').hidden = true; return typeof viewEfisien === 'function' ? viewEfisien() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#bigjpg') { $('#chatBtn').hidden = true; return typeof viewBigjpg === 'function' ? viewBigjpg() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#bigjpg2') { $('#chatBtn').hidden = true; return typeof viewBigjpg2 === 'function' ? viewBigjpg2() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#alighlyn') { $('#chatBtn').hidden = true; return typeof viewAlighlyn === 'function' ? viewAlighlyn() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#alighlyn2') { $('#chatBtn').hidden = true; return typeof viewAlighlyn2 === 'function' ? viewAlighlyn2() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#preset') { $('#chatBtn').hidden = true; return typeof viewPreset === 'function' ? viewPreset() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#upscale') { $('#chatBtn').hidden = true; return typeof viewUpscale === 'function' ? viewUpscale() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#wabot') { $('#chatBtn').hidden = true; return typeof viewWaBot === 'function' ? viewWaBot() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#wabot-owner') { $('#chatBtn').hidden = true; return typeof viewWaBot === 'function' ? viewWaBot() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#wabot2') { $('#chatBtn').hidden = true; return typeof viewWaBot2 === 'function' ? viewWaBot2() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#tiktok') { $('#chatBtn').hidden = true; return typeof viewTikTok === 'function' ? viewTikTok() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#down') { $('#chatBtn').hidden = true; return typeof viewDown === 'function' ? viewDown() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#mochaai') { $('#chatBtn').hidden = true; return typeof viewMochaAi === 'function' ? viewMochaAi() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#mochihd') { $('#chatBtn').hidden = true; return typeof viewMochiHD === 'function' ? viewMochiHD() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#statusserver') { $('#chatBtn').hidden = true; return typeof viewStatusServer === 'function' ? viewStatusServer() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#amzcloud') { $('#chatBtn').hidden = true; return typeof viewAmzCloud === 'function' ? viewAmzCloud() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#girlfriendgpt') { $('#chatBtn').hidden = true; return typeof viewGirlfriendGPT === 'function' ? viewGirlfriendGPT() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#templateviral') { $('#chatBtn').hidden = true; return typeof viewTemplateViral === 'function' ? viewTemplateViral() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#apirest') { $('#chatBtn').hidden = true; return typeof viewApiRest === 'function' ? viewApiRest() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#esrgan') { $('#chatBtn').hidden = true; return typeof viewEsrgan === 'function' ? viewEsrgan() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#servermc') { $('#chatBtn').hidden = true; return typeof viewServerMC === 'function' ? viewServerMC() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (/^#login(\/|$)/.test(h)) { $('#chatBtn').hidden = true; return typeof viewLogin === 'function' ? viewLogin(h) : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (/^#(m\/|kustom(\/|$))/.test(h)) { $('#chatBtn').hidden = true; return typeof viewKustom === 'function' ? viewKustom(h) : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (/^#nimegami(\/|$)/.test(h)) { $('#chatBtn').hidden = true; return typeof viewNimegami === 'function' ? viewNimegami(h) : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (/^#manga(\/|$)/.test(h)) { $('#chatBtn').hidden = true; return typeof viewManga === 'function' ? viewManga(h) : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (/^#anime(\/|$)/.test(h)) { $('#chatBtn').hidden = true; return typeof viewAnime === 'function' ? viewAnime(h) : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#tele') { $('#chatBtn').hidden = true; return typeof viewTelePublik === 'function' ? viewTelePublik() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#tele-owner') { $('#chatBtn').hidden = true; return typeof viewTeleBot === 'function' ? viewTeleBot() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#livecode') { $('#chatBtn').hidden = true; return typeof viewLiveCode === 'function' ? viewLiveCode() : (app.innerHTML = '<p class="note">Memuat…</p>'); }
  if (h === '#tools' || h === '#voice') { $('#chatBtn').hidden = true; return viewEmbed(h.slice(1)); }
  if (/^#games(\/|$)/.test(h)) { $('#chatBtn').hidden = true; return viewGames(h); }
  if (/^#premium(\/|$)/.test(h)) { $('#chatBtn').hidden = true; return viewPremium(h); }
  const m = h.match(/^#k(\d+)(?:-s(\d+|a))?$/);
  if (h !== '#harga' && !m) { // Home pilihan: tidak butuh data harga
    $('#chatBtn').hidden = !useDb;
    return viewMenu();
  }
  if (!cats.length) {
    $('#chatBtn').hidden = true;
    app.innerHTML = '<p class="note">Memuat harga…</p>';
    try { await ensureData(); } catch (e) { return useDb ? showDbError() : showFallback(); }
    if (location.hash !== h) return; // pengguna sudah pindah halaman, hashchange mengurus sisanya
  }
  const isCat = !!(m && cats[+m[1]]);
  $('#chatBtn').hidden = isCat || !useDb; // tombol chat hanya di halaman home
  if (isCat) return viewCat(+m[1], m[2] === undefined ? undefined : m[2] === 'a' ? 'a' : +m[2]);
  viewHome();
}
/* v22: transisi halaman. Halaman lama memudar, lalu route() jalan dan halaman baru masuk.
   Arah: ke halaman lebih dalam = masuk dari kanan, kembali = dari kiri. RPG hanya fade (tanpa transform, supaya layar game tidak bergeser). */
let routeTok = 0, routeDepth = 0, routePg = 0;
function hashDepth(h) { if (!h || h === '#') return 0; const x = h.slice(1); return 1 + (x.match(/[\/-]/g) || []).length; }
function routeAnim() {
  const tok = ++routeTok, h = location.hash, d = hashDepth(h), back = d < routeDepth;
  routeDepth = d;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = () => {
    if (tok !== routeTok) return; // sudah pindah lagi, hashchange berikutnya yang mengurus
    clearTimeout(routePg);
    app.classList.remove('pg-out', 'pg-in', 'back', 'fade');
    void app.offsetWidth; // mulai ulang animasi
    if (!reduce) {
      if (/^#games\/rpg/.test(h)) app.classList.add('fade');
      if (back) app.classList.add('back');
      app.classList.add('pg-in');
      routePg = setTimeout(() => app.classList.remove('pg-in', 'back', 'fade'), 900);
    }
    route();
  };
  if (reduce || !app.firstElementChild) return go();
  app.classList.remove('pg-in'); app.classList.add('pg-out');
  setTimeout(go, 160);
}
window.addEventListener('hashchange', routeAnim);
function viewFsPage(judul, info, buka) {
  document.title = judul;
  app.innerHTML = `<a class="back" href="#">Menu utama</a><section class="notice"><h2>${esc(judul)}</h2><p>${esc(info)}</p><button type="button" class="btn" id="fsOpen">Buka ${esc(judul)}</button></section>`;
  $('#fsOpen').onclick = buka;
  buka();
}

function viewMenu() {
  document.title = 'MochiLyn';
  app.innerHTML = `<h1>Pilih menu</h1><nav class="tiles">
    <a class="tile" href="#harga"><span class="tile-key">A</span><span class="tile-name">Harga Barang</span><span class="tile-sub">Cek daftar harga terbaru</span></a>
    <a class="tile" href="#premium"><span class="tile-key">B</span><span class="tile-name">Aplikasi Premium</span><span class="tile-sub">Alight Motion, CapCut, dan lainnya</span></a>
    <a class="tile" href="#bigjpg2"><span class="tile-key">C</span><span class="tile-name">Upscaling Bigjpg v2</span><span class="tile-sub">Upload gambar (Ilustrasi / Foto), perbesar 2× / 4×, noise &amp; format output, hasil tersimpan di browser</span></a>
    <a class="tile" href="#preset"><span class="tile-key">D</span><span class="tile-name">Preset &amp; Xml</span><span class="tile-sub">Preset, Xml, audio &amp; video Alight Motion siap pakai</span></a>
    <a class="tile" href="#anime"><span class="tile-key">E</span><span class="tile-name">AnimeLynn</span><span class="tile-sub">Tempat nonton anime: cari, genre, lanjut tonton, favorit, resolusi 360p–1080p, komentar</span></a>
    <a class="tile" href="#manga"><span class="tile-key">F</span><span class="tile-name">MangaLynn</span><span class="tile-sub">Tempat baca manga: cari, genre, lanjut baca, favorit, mode Slide / Scroll, komentar, level sendiri</span></a>
    <a class="tile" href="#alighlyn"><span class="tile-key">G</span><span class="tile-name">AlighLyn</span><span class="tile-sub">Editor minimal · generator &amp; verifikasi akun Alight Motion</span></a>
    <a class="tile" href="#alighlyn2"><span class="tile-key">H</span><span class="tile-name">AlighLyn v2</span><span class="tile-sub">Editor minimal · versi 2 (SQL terpisah)</span></a>
    <button type="button" class="tiles-more" id="tMore" aria-expanded="false" aria-controls="tRest"><span>Menu Lainnya</span><i aria-hidden="true">▾</i></button>
    <div class="tiles-rest" id="tRest" inert><div class="tiles-in">
    <a class="tile" href="#games"><span class="tile-key">I</span><span class="tile-name">Games</span><span class="tile-sub">Ludo online, Catur, dan RPG Open-World (survival)</span></a>
    <a class="tile" href="#wabot"><span class="tile-key">J</span><span class="tile-name">Bot WA</span><span class="tile-sub">Bot WhatsApp Kuroko: kode pairing / QR, nyala-mati, kirim pesan, log. Khusus Editor ke atas</span></a>
    <a class="tile" href="#tools"><span class="tile-key">K</span><span class="tile-name">Tools</span><span class="tile-sub">Multi-tool: downloader, sticker, preset, upscaler, dan lainnya</span></a>
    <a class="tile" href="#voice"><span class="tile-key">L</span><span class="tile-name">Voice Swaps</span><span class="tile-sub">Voice chat per room + pengubah suara</span></a>
    <a class="tile" href="#livecode"><span class="tile-key">M</span><span class="tile-name">MochiLiveCode</span><span class="tile-sub">Tes kode semua bahasa + live preview</span></a>
    <a class="tile" href="#upscale"><span class="tile-key">N</span><span class="tile-name">Upscaling WebGL</span><span class="tile-sub">Perbesar gambar / video 2×–12× + naikkan FPS (GPU)</span></a>
    <a class="tile" href="#efisien"><span class="tile-key">O</span><span class="tile-name">Video/Foto Efisien</span><span class="tile-sub">Kecilkan ukuran file tanpa ubah resolusi &amp; FPS (berat)</span></a>
    <a class="tile" href="#tele"><span class="tile-key">P</span><span class="tile-name">Bot Tele</span><span class="tile-sub">Bot Telegram untuk semua orang: token @BotFather, nama bot, 5 perintah REST API</span></a>
    <a class="tile" href="#servermc"><span class="tile-key">Q</span><span class="tile-name">ServerMC</span><span class="tile-sub">Khusus Owner: server Minecraft Bedrock (nyala / mati, pengaturan lengkap, backup)</span></a>
    <a class="tile tile-off" href="#bigjpg"><span class="tile-key">R</span><span class="tile-name">Upscaling Bigjpg AI [Fix]</span><span class="tile-sub">Sedang diperbaiki (ditutup sementara)</span></a>
    <a class="tile" href="#tiktok"><span class="tile-key">S</span><span class="tile-name">Bot TikTok</span><span class="tile-sub">Khusus Owner: chat Live, DM, dan komentar TikTok langsung dari website</span></a>
    <a class="tile" href="#wabot2"><span class="tile-key">T</span><span class="tile-name">Bot WA 2</span><span class="tile-sub">Khusus Owner: WhatsApp bot kedua (server/panel Kuroko terpisah) — kode pairing / QR, nyala-mati, perintah buatan, log</span></a>
    <a class="tile" href="#nimegami"><span class="tile-key">U</span><span class="tile-name">Nimegami</span><span class="tile-sub">Website streaming anime: beranda, cari, katalog, genre, episode, pemutar, favorit &amp; lanjut tonton</span></a>
    <a class="tile" href="#down"><span class="tile-key">V</span><span class="tile-name">MochiDown</span><span class="tile-sub">Downloader video &amp; audio dari link (yt-dlp): pilih kualitas 144p–4K / MP3, simpan di browser atau CDN Yonz</span></a>
    <a class="tile" href="#esrgan"><span class="tile-key">W</span><span class="tile-name">Real-ESRGAN</span><span class="tile-sub">Perbesar &amp; pertajam foto / anime 2× atau 4× pakai AI Real-ESRGAN (jalan di server, pilih model Cepat atau HD Kualitas)</span></a>
    <a class="tile" href="#mochaai"><span class="tile-key">X</span><span class="tile-name">Flery</span><span class="tile-sub">Ngobrol, nyuruh, belajar &amp; koding bareng AI tsundere yang jalan di server MochiLyn (di WhatsApp: .ml)</span></a>
    <a class="tile" href="#mochihd"><span class="tile-key">Y</span><span class="tile-name">MochiHD-Video</span><span class="tile-sub">HD-kan video (maks 60 detik) 2× / 4×: mesin Cepat atau AI Real-ESRGAN, dikerjakan di server (bisa 20+ menit), hasil di CDN Zass</span></a>
    <a class="tile" href="#apirest"><span class="tile-key">Z</span><span class="tile-name">API REST</span><span class="tile-sub">Pakai MochiDown, Real-ESRGAN &amp; MochiHD-Video dari skrip sendiri lewat API key (mochilynkey…), 64 proses per hari</span></a>
    <a class="tile" href="#templateviral"><span class="tile-key">AA</span><span class="tile-name">Template Viral</span><span class="tile-sub">Cari template video Alight Motion &amp; CapCut, lihat preview, lalu render lewat bot WA (.tvexport)</span></a>
    <a class="tile" href="#girlfriendgpt"><span class="tile-key">AB</span><span class="tile-name">GirlfriendGPT</span><span class="tile-sub">Daftar karakter gptgirlfriend.online (18+), cari lewat web atau bot WA (.chi)</span></a>
    <a class="tile" href="#amzcloud"><span class="tile-key">AD</span><span class="tile-name">AMZ Clouds</span><span class="tile-sub">Isi preset Alight Motion dengan fotomu lalu render MP4 di server, tanpa bot WA</span></a>
    </div></div></nav>`;
  const tm = document.getElementById('tMore');
  if (tm) tm.onclick = () => { const o = tm.getAttribute('aria-expanded') !== 'true'; tm.setAttribute('aria-expanded', o); const r = document.getElementById('tRest'); r.classList.toggle('on', o); r.inert = !o; if (o) setTimeout(() => tm.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  if (typeof tataTerap === 'function') { try { tataTerap(); } catch (e) { /* tata letak gagal: pakai urutan bawaan */ } } // v173: susun ulang menu sesuai tata letak Owner (sebelum menu kustom dipasang)
  if (typeof kzHome === 'function') kzHome(); // v165: menu kustom buatan Owner
  if (typeof hmMenu === 'function') hmMenu(); // v63: tandai menu ditutup + panel Owner
  if (typeof tataPanel === 'function') { try { tataPanel(); } catch (e) { console.error('tata letak', e); } } // v173: panel Tata letak (Owner)
}

/* ---------- Menu yang membuka situs lain di dalam halaman (Tools, Voice Swaps) ---------- */
// Alamat situs ada di sini. Ganti kalau pindah domain.
const EMBEDS = {
  tools: { title: 'Tools', url: 'https://mocvha-multitool.vercel.app/', allow: 'clipboard-write; fullscreen; autoplay; downloads' },
  voice: { title: 'Voice Swaps', url: 'https://voicelynv10.vercel.app/', allow: 'microphone; camera; autoplay; clipboard-write; fullscreen; display-capture; screen-wake-lock' }
};
function viewEmbed(key) {
  const E = EMBEDS[key];
  document.title = E.title + ' – MochiLyn';
  document.body.classList.add('embed-on');
  app.innerHTML = `<a class="back" href="#">Menu utama</a>
    <div class="embed-head"><h1>${esc(E.title)}</h1>
      <div class="embed-btns"><button type="button" class="mini" id="emReload">Muat ulang</button><a class="mini" href="${esc(E.url)}" target="_blank" rel="noopener">Buka di tab baru</a></div></div>
    <div class="embed-box"><p class="note embed-load" id="emLoad">Memuat ${esc(E.title)}…</p>
      <iframe id="emFrame" class="embed-frame" title="${esc(E.title)}" src="${esc(E.url)}" allow="${esc(E.allow)}" referrerpolicy="no-referrer-when-downgrade" loading="eager"></iframe></div>
    <p class="hint">Layar kosong atau menolak tampil? Tekan "Buka di tab baru".</p>`;
  const fr = $('#emFrame');
  fr.addEventListener('load', () => { const l = $('#emLoad'); if (l) l.hidden = true; });
  $('#emReload').onclick = () => { const l = $('#emLoad'); if (l) l.hidden = false; fr.src = E.url; };
}

function viewHome() {
  document.title = 'MochiLyn';
  const ownBar = isOwner() && useDb ? '<div class="owner-bar"><button type="button" class="mini" id="addKat">+ Tambah kategori</button></div>' : '';
  const bindKat = () => { const b = $('#addKat'); if (b) b.onclick = () => katDialog(null); };
  if (!cats.length) { app.innerHTML = '<a class="back" href="#">Menu utama</a>' + ownBar + '<p class="note">Belum ada kategori.</p>'; bindKat(); return; }
  app.innerHTML = '<a class="back" href="#">Menu utama</a><h1>Pilih kategori</h1><input id="qAll" class="search" type="search" placeholder="Cari barang di semua kategori" autocomplete="off">' + ownBar + '<div id="allRes"></div><nav class="tiles" id="katTiles">' + cats.map((c, i) => {
    const n = c.subs.reduce((a, s) => a + s.items.length, 0);
    const subs = c.subs.length > 1 ? c.subs.map((s, j) => String.fromCharCode(97 + j) + '. ' + s.name).join('  ') : '';
    return `<a class="tile" href="#k${i}">${c.image ? `<span class="tile-img"><img src="${esc(c.image)}" alt="" loading="lazy"></span>` : ''}<span class="tile-name">${esc(c.name)}</span>${subs ? `<span class="tile-sub">${esc(subs)}</span>` : ''}<span class="tile-count">${n} barang</span></a>`;
  }).join('') + '</nav>';
  bindKat();
  const semua = cats.flatMap((c, ci) => c.subs.flatMap((sb, si) => (sb.items || []).map(i => ({ i, c, ci, sb, si }))));
  $('#qAll').addEventListener('input', () => {
    const q = $('#qAll').value.trim(), box = $('#allRes'), tl = $('#katTiles');
    if (!q) { box.innerHTML = ''; tl.hidden = false; return; }
    tl.hidden = true;
    const hit = cariMirip(semua, q, x => x.i.name);
    if (!hit.length) { box.innerHTML = `<p class="note">Tidak ada barang yang cocok dengan “${esc(q)}”.</p>`; return; }
    box.innerHTML = `<p class="hint">${hit.length} hasil${hit.length > 60 ? ' (60 teratas)' : ''}</p>` + hit.slice(0, 60).map(({ i, c, ci, sb, si }) => {
      const real = c.subs.length > 1 && /^semua$/i.test(sb.name.trim()) ? `#k${ci}` : `#k${ci}-s${si}`;
      return `<article class="item"><h3>${esc(i.name)}</h3><a class="item-sub" href="${real}">${esc(c.name)}${c.subs.length > 1 ? ' › ' + esc(sb.name) : ''}</a>${i.image ? `<img class="item-img" src="${esc(i.image)}" alt="${esc(i.name)}" loading="lazy">` : ''}<div class="stickers">` +
        i.prices.map(p => stickerHtml(i, p)).join('') + '</div></article>';
    }).join('');
  });
}

/* ---------- Pencarian mirip (nama sama / mirip, salah ketik ringan) ---------- */
const normNama = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) {
  if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let x = 1; x <= a.length; x++) {
    const cur = [x];
    for (let y = 1; y <= b.length; y++) cur[y] = Math.min(prev[y] + 1, cur[y - 1] + 1, prev[y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// skor 0 = tidak cocok; makin besar makin cocok. Cocok persis > mengandung kata > mirip (typo kecil) per kata.
function skorNama(nama, q) {
  const n = normNama(nama), qs = normNama(q); if (!qs) return 1;
  if (n === qs) return 100;
  if (n.includes(qs)) return 80 - Math.min(20, (n.length - qs.length) / 3);
  const nt = n.split(' '), qt = qs.split(' '); let tot = 0;
  for (const t of qt) {
    let best = 0;
    for (const w of nt) {
      if (w === t) best = Math.max(best, 1);
      else if (w.includes(t) || (w.length >= 3 && t.includes(w))) best = Math.max(best, .85);
      else { const mx = t.length >= 8 ? 2 : t.length >= 4 ? 1 : 0, d = lev(t, w); if (d <= mx) best = Math.max(best, .7 - .1 * d); }
    }
    if (!best) return 0; tot += best;
  }
  return 40 * tot / qt.length;
}
const cariMirip = (items, q, getNama) => !normNama(q) ? items : items.map(x => ({ x, sc: skorNama(getNama(x), q) })).filter(y => y.sc > 0).sort((a, b) => b.sc - a.sc).map(y => y.x);

/* si: angka = sub kategori biasa; 'a' atau kosong (kalau ada >1 sub) = tab "Semua" (gabungan semua sub kategori di kategori ini) */
function viewCat(ci, si) {
  const c = cats[ci], multi = c.subs.length > 1;
  const semuaIdx = multi ? c.subs.findIndex(x => /^semua$/i.test(x.name.trim())) : -1;   // sub asli bernama "Semua" (kalau ada) jadi tempat tambah barang di tab Semua
  let virt = false;
  if (!multi) si = 0;
  else if (si === undefined || si === 'a' || si === semuaIdx || !c.subs[si]) { virt = true; si = semuaIdx; }
  const s = si >= 0 ? c.subs[si] : null;           // sub tujuan (nyata)
  const items = virt ? c.subs.flatMap(x => (x.items || []).map(i => ({ i, sub: x }))) : (s ? (s.items || []).map(i => ({ i, sub: s })) : []);
  const own = isOwner();
  document.title = c.name + ' – MochiLyn';
  const tabs = multi ? [`<a role="tab" class="tab" aria-selected="${virt}" href="#k${ci}-sa">Semua</a>`].concat(c.subs.map((x, j) => j === semuaIdx ? '' :
    `<a role="tab" class="tab" aria-selected="${!virt && j === si}" href="#k${ci}-s${j}">${x.image ? `<img class="tab-img" src="${esc(x.image)}" alt="" loading="lazy">` : ''}${esc(x.name)}</a>`)).join('') : '';
  const banner = (!virt && s && s.image) || c.image;
  app.innerHTML = `<a class="back" href="#harga">Semua kategori</a><h1>${esc(c.name)}</h1>
    ${multi ? `<div class="tabs" role="tablist">${tabs}</div>` : ''}
    ${banner ? `<img class="cat-banner" src="${esc(banner)}" alt="${esc(c.name)}" loading="lazy">` : ''}
    ${own && useDb ? '<div class="owner-bar"><button type="button" class="mini" id="addSub">+ Sub kategori</button>' + (!virt && s ? '<button type="button" class="mini" id="editSub">Ubah sub kategori</button>' : '') + '<button type="button" class="mini" id="editKat">Ubah kategori</button></div>' : ''}
    ${own && s ? '<button type="button" class="btn add" id="addItem">+ Tambah barang</button>' : (own && virt ? '<p class="hint">Pilih sub kategori dulu untuk menambah barang.</p>' : '')}
    <input id="q" class="search" type="search" placeholder="Cari di ${esc(virt || !s ? c.name : s.name)}" autocomplete="off">
    <div id="list"></div>`;
  const list = $('#list');
  const draw = () => {
    if (!virt && !s) { list.innerHTML = '<p class="note">Belum ada sub kategori.</p>'; return; }
    if (!virt && s.error) { list.innerHTML = `<p class="note">File ${esc(s.file)} belum bisa dibaca. Cek nama file di data/menu.txt.</p>`; return; }
    if (!items.length) { list.innerHTML = '<p class="note">Belum ada barang.</p>'; return; }
    const q = $('#q').value.trim();
    const shown = cariMirip(items, q, x => x.i.name);
    if (!shown.length) { list.innerHTML = `<p class="note">Tidak ada hasil untuk “${esc(q)}”.</p>`; return; }
    list.innerHTML = shown.map(({ i, sub }) => `<article class="item"><h3>${esc(i.name)}</h3>${virt && multi ? `<span class="item-sub">${esc(sub.name)}</span>` : ''}${i.image ? `<img class="item-img" src="${esc(i.image)}" alt="${esc(i.name)}" loading="lazy">` : ''}<div class="stickers">` +
      i.prices.map(p => stickerHtml(i, p)).join('') + '</div>' +
      (own && useDb ? `<div class="owner-actions"><button type="button" class="mini" data-act="edit" data-id="${i.id}">Ubah</button><button type="button" class="mini danger" data-act="del" data-id="${i.id}">Hapus</button></div>` : '') +
      '</article>').join('');
  };
  $('#q').addEventListener('input', draw);
  draw();
  if (own && useDb) { $('#addSub').onclick = () => subDialog(ci); $('#editKat').onclick = () => katDialog(c); const es = $('#editSub'); if (es) es.onclick = () => subDialog(ci, si); }
  if (own && useDb) {
    const ai = $('#addItem'); if (ai) ai.onclick = () => openEdit(s, null);
    list.onclick = async e => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const x = items.find(z => String(z.i.id) === b.dataset.id);
      if (!x) return;
      if (b.dataset.act === 'edit') return openEdit(x.sub, x.i);
      if (!(await konfirm(`Hapus "${x.i.name}"?`))) return;
      try { await api(`/rest/v1/barang?id=eq.${x.i.id}`, { method: 'DELETE' }); if (x.i.image && typeof imgHapus === 'function') imgHapus(x.i.image); await loadDb(); route(); }
      catch (err) { kabar('Gagal menghapus. Coba login owner lagi.'); }
    };
  }
}

/* ---------- Login owner ---------- */
$('#ownerBtn').onclick = () => {
  if (!useDb) { kabar('Fitur owner butuh Supabase. Isi dulu SUPABASE_URL dan SUPABASE_ANON_KEY di config.js.'); return; }
  if (isOwner()) { setSession(null); route(); return; }
  $('#loginForm').reset(); $('#loginErr').textContent = ''; $('#loginDlg').showModal();
};
$('#loginCancel').onclick = () => $('#loginDlg').close();
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const u = $('#lu').value.trim();
  const email = u.includes('@') ? u : u.toLowerCase() + '@' + cfg.OWNER_EMAIL_DOMAIN;
  try {
    const r = await fetch(cfg.SUPABASE_URL + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: $('#lp').value })
    });
    if (!r.ok) throw new Error();
    setSession(await r.json());
    $('#loginDlg').close(); route();
  } catch (err) { $('#loginErr').textContent = 'Username atau password salah.'; }
};

/* ---------- Tambah / ubah barang ---------- */
function addRow(p = { label: '', raw: '' }) {
  const d = document.createElement('div');
  d.className = 'prow';
  d.innerHTML = `<input class="pl" placeholder="Label, mis. 1 batang" value="${esc(p.label)}"><input class="pv" placeholder="Harga, mis. 2,5k" value="${esc(p.raw)}"><button type="button" class="x" aria-label="Hapus baris">×</button>`;
  d.querySelector('.x').onclick = () => d.remove();
  $('#rows').appendChild(d);
}
function openEdit(sub, item) {
  editing = { sub, item, image: item ? item.image || null : null, saved: false };
  $('#editTitle').textContent = item ? 'Ubah barang' : 'Tambah barang';
  $('#en').value = item ? item.name : '';
  $('#rows').innerHTML = '';
  (item && item.prices.length ? item.prices : [undefined]).forEach(p => addRow(p));
  $('#editErr').textContent = '';
  if (typeof imgFieldDraw === 'function') imgFieldDraw();
  $('#editDlg').showModal();
}
$('#addRow').onclick = () => addRow();
$('#editCancel').onclick = () => $('#editDlg').close();
$('#editForm').onsubmit = async e => {
  e.preventDefault();
  const nama = $('#en').value.trim();
  const harga = [...document.querySelectorAll('#rows .prow')].map(r => ({
    label: r.querySelector('.pl').value.trim(), harga: r.querySelector('.pv').value.trim()
  })).filter(p => p.label || p.harga);
  if (harga.some(p => !p.label || toRupiah(p.harga) === null)) {
    $('#editErr').textContent = 'Isi label dan harga dengan benar, contoh 2,5k atau 28000.'; return;
  }
  try {
    const gambar = editing.image || null;
    const pakaiGbr = !!(gambar || (editing.item && editing.item.image));   // kolom gambar hanya dikirim kalau memang ada foto (supaya tetap bisa simpan walau gambar-setup.sql belum dijalankan)
    const simpan = g => editing.item
      ? api(`/rest/v1/barang?id=eq.${editing.item.id}`, { method: 'PATCH', body: Object.assign({ nama, harga }, g ? { gambar } : {}) })
      : api('/rest/v1/barang', { method: 'POST', body: Object.assign({ sub_id: editing.sub.id, nama, harga, urutan: Math.max(0, ...editing.sub.items.map(i => i.order || 0)) + 1 }, g ? { gambar } : {}) });
    await simpan(pakaiGbr);
    editing.saved = true;
    if (editing.item && editing.item.image && editing.item.image !== gambar && typeof imgHapus === 'function') imgHapus(editing.item.image);
    $('#editDlg').close(); await loadDb(); route();
  } catch (err) {
    let m = String(err && err.message || err); try { const j = JSON.parse(m); m = j.message || j.hint || j.error || m; } catch (e2) { /* bukan JSON */ }
    $('#editErr').textContent = 'Gagal menyimpan: ' + m.slice(0, 160) + (/gambar/i.test(m) ? ' (jalankan gambar-setup.sql untuk kolom foto)' : /row-level|permission|jwt|401|403/i.test(m) ? ' (login owner lagi)' : '');
  }
};

/* ---------- Chat global + akun (lihat chat-setup.sql dan chat-v2-setup.sql) ---------- */
const CKEY = 'harga_chat_session';
const CHAT_ERR = {
  username_tidak_valid: 'Username 3–20 karakter, hanya huruf, angka, dan _ (garis bawah).',
  username_dipakai: 'Username itu tidak tersedia. Coba yang lain.',
  password_pendek: 'Password minimal 6 karakter.',
  password_panjang: 'Password maksimal 64 karakter.',
  login_salah: 'Username atau password salah.',
  terlalu_banyak_percobaan: 'Terlalu banyak percobaan gagal. Coba lagi 10 menit lagi.',
  terlalu_sering: 'Pendaftaran sedang ramai. Coba lagi sebentar.',
  sesi_habis: 'Sesi habis atau akun ini dipakai di perangkat lain (1 akun hanya bisa online di 1 perangkat). Silakan masuk lagi.',
  pesan_tidak_valid: 'Pesan kosong atau lebih dari 500 karakter.',
  terlalu_cepat: 'Pelan-pelan, kamu mengirim terlalu cepat.',
  stiker_tidak_valid: 'Stiker tidak valid.',
  pp_tidak_valid: 'Foto tidak valid.',
  pp_terlalu_besar: 'Foto terlalu besar.',
  warna_tidak_valid: 'Format warna tidak valid.',
  warna_khusus_admin: 'Warna bebas, gradasi, dan animasi hanya untuk Admin ke atas.',
  bukan_owner: 'Khusus owner.',
  user_tidak_ada: 'Pengguna tidak ditemukan.',
  email_tidak_valid: 'Format email tidak valid.',
  email_dipakai: 'Email itu sudah dipakai akun lain.',
  email_tidak_terdaftar: 'Email itu belum terdaftar di akun chat mana pun. Akun lama tanpa email belum bisa reset sandi.',
  otp_belum_valid: 'Verifikasi email gagal. Minta kode OTP baru.',
  butuh_otp: 'Pendaftaran sekarang memakai kode OTP email.'
};
const CLAIM_ERR = {
  sesi_habis: 'Sesi chat habis. Masuk lagi di Chat, lalu klaim dari Pesanan saya.',
  belum_lunas: 'Pesanan belum lunas.',
  bukan_produk_editor: 'Hanya Alight Motion atau CapCut Premium yang memberi role Editor.',
  sudah_diklaim: 'Pesanan ini sudah diklaim akun lain.',
  tidak_ada: 'Pesanan tidak ditemukan.'
};
const STIKER = Array.from({ length: 20 }, (_, i) => 's' + String(i + 1).padStart(2, '0'));
const OWNER_NAME = 'MochiLyn';
let chat = null;          // { token, username, uid, role, pv } kalau sudah masuk akun chat
let chatMode = 'masuk';   // 'masuk' | 'daftar'
let chatLast = 0;         // id pesan terakhir yang sudah tampil
let chatTimer = 0;
let chatPolling = false;
let replyTo = null;       // { id, nama, teks }
const chatNames = new Set();
const ppCache = {}, ppBusy = new Set();

try { const s = JSON.parse(localStorage.getItem(CKEY) || 'null'); if (s && s.token) chat = { token: s.token, username: s.username, uid: 0, role: 'member', pv: 0 }; } catch (e) { chat = null; }
const saveChat = d => {
  chat = d ? { token: d.token, username: d.username, uid: d.uid || 0, role: d.role || 'member', pv: d.pv || 0 } : null;
  try { chat ? localStorage.setItem(CKEY, JSON.stringify({ token: chat.token, username: chat.username })) : localStorage.removeItem(CKEY); } catch (e) {}
};
const rpc = (fn, body) => api('/rest/v1/rpc/' + fn, { method: 'POST', body });
const chatMsg = e => {
  const t = String(e && e.message || e);
  if (/Could not find the function|PGRST202|404/.test(t)) return 'Fitur chat belum aktif. Jalankan chat-setup.sql lalu chat-v2-setup.sql di Supabase.';
  return 'Koneksi bermasalah. Coba lagi.';
};
const errTxt = r => r.error === 'diblokir' ? `Kamu diblokir sementara oleh owner. Sisa sekitar ${r.sisa} menit.` : (CHAT_ERR[r.error] || 'Gagal. Coba lagi.');
const tokenNow = () => isOwner() ? null : (chat ? chat.token : null);
const myUid = () => isOwner() ? 0 : (chat ? chat.uid : -1);
const myName = () => isOwner() ? OWNER_NAME : (chat ? chat.username : '?');

async function refreshMe() {
  if (!chat) return false;
  const r = await rpc('chat_saya', { p_token: chat.token });
  if (r.error) { saveChat(null); return false; }
  chat.uid = r.id; chat.role = r.role; chat.pv = r.pv; chat.username = r.username;
  return true;
}

/* ----- tampilan nama, tag, avatar ----- */
/* Role (v18): Owner > SubOwner > Admin > Editor > Pro > Member. Aturan sebenarnya dijaga di database (chat-v3-setup.sql). */
const ROLE_LABEL = { owner: 'Owner', coowner: 'Owner', subowner: 'SubOwner', admin: 'Admin', editor: 'Editor', pro: 'Pro' };
const ROLE_NAME = { member: 'Member', pro: 'Pro', editor: 'Editor', admin: 'Admin', subowner: 'SubOwner' };
const roleNama = r => (r === 'coowner' || r === 'owner') ? 'Owner' : (ROLE_NAME[r] || 'Member');   // v214: Owner tambahan dulu tampil "Member"
const ROLE_RANK = { member: 0, pro: 1, editor: 2, admin: 3, subowner: 4, coowner: 5, owner: 5 };
/* v172: centang verifikasi. VERIF = username (huruf kecil) yang bercentang, diisi owner.js dari verif_daftar(). Owner & Owner tambahan selalu bercentang. */
const VERIF = new Set();
const VF = '<span class="vf" title="Terverifikasi" role="img" aria-label="Terverifikasi">✓</span>';
const myRank = () => isOwner() ? 5 : chat ? (ROLE_RANK[chat.role] || 0) : 0;
// boleh mengatur (role / blokir) orang ini? Editor ke atas; Admin & Editor hanya yang di bawahnya; SubOwner siapa pun kecuali Owner.
const canManage = tr => { const mr = myRank(); if (mr < 2 || tr === 'owner' || (tr === 'coowner' && !isOwner())) return false; return mr >= 4 || (ROLE_RANK[tr] || 0) < mr; };
// role yang boleh diberikan: Owner & SubOwner semua; Admin & Editor hanya yang di bawah role-nya.
const assignable = () => { const mr = myRank(); return Object.keys(ROLE_NAME).filter(r => mr >= 4 || ROLE_RANK[r] < mr); };
function nameHtml(name, role) {
  if (role === 'owner') return `<span class="nm">${esc(OWNER_NAME)}</span>${VF} <span class="rl owner">[Owner]</span> <span class="kao">//&gt;_&lt;//</span>`;
  const vn = String(name == null ? '' : name).toLowerCase(), cek = role === 'coowner' || VERIF.has(vn);
  return `<span class="nm" data-vn="${esc(vn)}">${esc(name)}</span>${cek ? VF : ''}` + (ROLE_LABEL[role] ? ` <span class="rl ${role === 'coowner' ? 'owner' : esc(role)}">[${ROLE_LABEL[role]}]</span>` : (name === 'bot' || name === 'Flery') ? ' <span class="rl bot">[Bot]</span>' : '');
}
const myTags = () => isOwner() ? ['owner', 'mochilyn', 'mochilynimup'] : chat ? [chat.username.toLowerCase()] : [];
const TAG_RE = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{3,20})/g;
function fmtText(s) {
  const mine = myTags();
  return esc(s).replace(TAG_RE, (_, a, n) => `${a}<span class="tag${mine.includes(n.toLowerCase()) ? ' me' : ''}">@${n}</span>`);
}
const mentionsMe = s => { const mine = myTags(); return !!mine.length && [...String(s).matchAll(TAG_RE)].some(m => mine.includes(m[2].toLowerCase())); };
const avaInit = n => esc(String(n || '?').trim().slice(0, 1).toUpperCase());
// v93: kalau gambar gagal dimuat, kembali ke huruf awal (bukan kotak hitam/kosong)
const AVA_ERR = `onerror="var p=this.parentNode;p.innerHTML='<i></i>';p.firstChild.textContent=p.dataset.i||'?'"`;
const avaImg = src => `<img src="${src}" alt="" ${AVA_ERR}>`;
const avaInner = (uid, name) => ppCache[uid] && ppCache[uid].src ? avaImg(ppCache[uid].src) : `<i>${avaInit(name)}</i>`;
const avaHtml = (uid, name) => `<span class="ava" data-uid="${uid}" data-i="${avaInit(name)}">${avaInner(uid, name)}</span>`;
function paintAva(uid) {
  const c = ppCache[uid]; if (!c || !c.src) return;
  document.querySelectorAll(`.ava[data-uid="${uid}"]`).forEach(el => { el.innerHTML = avaImg(c.src); });
}
function resetAva(uid) { // foto dihapus: kembali ke huruf awal
  document.querySelectorAll(`.ava[data-uid="${uid}"]`).forEach(el => { el.innerHTML = `<i>${esc(el.dataset.i || '?')}</i>`; });
}
function paintMyAva() { const el = $('#chatPpAva'); if (!el) return; el.dataset.uid = myUid(); el.dataset.i = avaInit(myName()); el.innerHTML = avaInner(myUid(), myName()); }
async function toBlobUrl(dataUrl) {
  if (/^https:\/\//.test(dataUrl)) return dataUrl;   // v319: foto di CDN Zass = link biasa (tanpa CORS, cukup untuk <img>)
  try { return URL.createObjectURL(await (await fetch(dataUrl)).blob()); } catch (e) { return dataUrl; }
}
async function loadPps(list) {
  const want = new Map();
  for (const { uid, pv } of list) { if (uid >= 0 && pv > 0 && !(ppCache[uid] && ppCache[uid].pv >= pv) && !ppBusy.has(uid)) want.set(uid, Math.max(pv, want.get(uid) || 0)); }
  const all = [...want.keys()];
  for (let i = 0; i < all.length; i += 20) { // v93: semua akun diproses (dulu hanya 20 pertama, sisanya tanpa foto)
    const ids = all.slice(i, i + 20);
    ids.forEach(u => ppBusy.add(u));
    try {
      const r = await rpc('chat_pp_ambil', { p_token: tokenNow(), p_ids: ids });
      if (!r || r.error) continue;
      for (const uid of ids) {
        const d = r.pp && r.pp[uid], old = ppCache[uid];
        try {
          const src = d ? await toBlobUrl(d) : ''; // tanpa foto = sudah dihapus: catat supaya tidak diminta ulang tiap 3 detik
          ppCache[uid] = { pv: want.get(uid), src };
          if (src) paintAva(uid); else resetAva(uid);
          if (uid === myUid()) paintMyAva();
          if (old && old.src && old.src.startsWith('blob:')) URL.revokeObjectURL(old.src);
        } catch (e) {}
      }
    } catch (e) {} finally { ids.forEach(u => ppBusy.delete(u)); }
  }
}

/* ----- masuk / keluar / buka-tutup ----- */
let chatGuest = false;   // v120: lihat saja tanpa login
function chatView() {
  const owner = isOwner();
  if (chat || owner) chatGuest = false;
  const showAuth = !chat && !owner && !chatGuest;
  const guest = chatGuest && !chat && !owner;
  $('#guestBar').hidden = !guest; $('#chatForm').hidden = guest;
  $('#chatAuth').hidden = !showAuth;
  $('#chatRoom').hidden = showAuth;
  $('#chatWho').innerHTML = owner ? nameHtml(OWNER_NAME, 'owner') : chat ? nameHtml(chat.username, chat.role) : '';
  $('#chatOut').hidden = owner || !chat;
  $('#chatPp').hidden = showAuth || guest;
  if (showAuth) setChatMode(chatMode); else if (!guest) paintMyAva();
}
/* ----- OTP email (MochiLyn-Code): kode 6 digit dikirim Supabase Auth, lihat otp-setup.sql -----
   Sesi hasil verifikasi OTP hanya dipakai SEKALI untuk membuktikan email ke fungsi chat_daftar_otp.
   Sesi itu TIDAK disimpan (isOwner() = ada session, jadi menyimpannya akan terbaca sebagai owner). */
let otpSent = false, otpTimer = 0;
const MAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const authHdr = tok => Object.assign({ apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {});
async function rawRpc(fn, body, tok) {
  const r = await fetch(cfg.SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: authHdr(tok), body: JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(t || r.status);
  return t ? JSON.parse(t) : null;
}
function resendCd(n) {
  const b = $('#cResend'); clearInterval(otpTimer);
  const tick = () => { b.disabled = n > 0; b.textContent = n > 0 ? `Kirim ulang (${n})` : 'Kirim ulang kode'; if (n-- <= 0) clearInterval(otpTimer); };
  tick(); otpTimer = setInterval(tick, 1000);
}
const RESEND_SEC = 5; // jeda tombol "Kirim ulang kode"
const authBtnText = () => chatMode === 'masuk' ? 'Masuk' : !otpSent ? 'Kirim kode OTP' : chatMode === 'lupa' ? 'Verifikasi & ganti sandi' : 'Verifikasi & buat akun';
/* v321: captcha dialog Chat lama (Masuk / Daftar langkah isi data) */
let chatCap = null;
function chatCapSync() {
  if (!chatCap && typeof capMount === 'function' && $('#cCap')) chatCap = capMount($('#cCap'));
  if (chatCap) chatCap.show(chatMode === 'masuk' || (chatMode === 'daftar' && !otpSent));
}
function otpStep(on) {
  otpSent = on;
  clearInterval(otpTimer); otpTimer = 0;
  ['#cu', '#ce', '#cp', '#cp2'].forEach(s => { $(s).readOnly = on; });
  $('#cotpWrap').hidden = !on;
  $('#cotp').required = on;
  $('#cotpBar').hidden = !on;
  if (!on) $('#cotpInfo').textContent = '';
  $('#chatAuthBtn').textContent = authBtnText();
  if (on) { $('#cotp').value = ''; resendCd(RESEND_SEC); $('#cotp').focus(); }
  chatCapSync();
}
async function verifyOtp(mail) {
  const v = await fetch(cfg.SUPABASE_URL + '/auth/v1/verify', {
    method: 'POST', headers: authHdr(),
    body: JSON.stringify({ type: 'email', email: mail, token: $('#cotp').value.replace(/\s/g, '') })
  });
  if (!v.ok) { $('#chatAuthErr').textContent = 'Kode salah atau sudah kedaluwarsa. Periksa lagi atau kirim ulang kode.'; return null; }
  return (await v.json()).access_token || null; // dipakai sekali, tidak disimpan
}
async function sendOtp(mail) {
  const r = await fetch(cfg.SUPABASE_URL + '/auth/v1/otp', { method: 'POST', headers: authHdr(), body: JSON.stringify({ email: mail, create_user: true }) });
  if (!r.ok) {
    const t = await r.text();
    let j = {}; try { j = JSON.parse(t) || {}; } catch (e) {}
    const code = String(j.error_code || j.code || ''), info = code + ' ' + String(j.msg || j.message || j.error_description || t || '');
    let m;
    if (r.status === 429 || /rate.?limit|security purposes/i.test(info)) m = 'Terlalu sering meminta kode. Tunggu sebentar lalu coba lagi.';
    else if (/signup|otp_disabled|not allowed/i.test(info)) m = 'Pendaftaran email dimatikan di Supabase. Aktifkan provider Email dan "Allow new users to sign up".';
    else if (/invalid/i.test(info) && r.status < 500) m = 'Email ditolak Supabase (tidak valid). Periksa penulisan emailnya.';
    else if (r.status >= 500 || /sending|smtp|unexpected_failure/i.test(info)) m = 'Supabase gagal mengirim email. Periksa SMTP (username dan App Password Gmail) dan template email di Supabase.';
    else m = 'Kode OTP gagal dikirim. Periksa emailnya atau coba lagi nanti.';
    $('#chatAuthErr').textContent = m + ' [' + (code || r.status) + ']';
    return false;
  }
  otpStep(true);
  $('#cotpInfo').textContent = 'Kode 6 digit dikirim ke ' + mail + '. Cek juga folder spam.';
  return true;
}

function setChatMode(m) {
  const keep = otpSent && m !== 'masuk' && m === chatMode; // buka ulang chat saat menunggu kode: jangan reset
  chatMode = m;
  const reg = m === 'daftar', lupa = m === 'lupa', otpMode = reg || lupa;
  $('#tabMasuk').setAttribute('aria-selected', String(m === 'masuk'));
  $('#tabDaftar').setAttribute('aria-selected', String(reg));
  $('#cuWrap').hidden = lupa;
  $('#cu').required = !lupa;
  $('#ceWrap').hidden = !otpMode;
  $('#ce').required = otpMode;
  $('#cp2Wrap').hidden = !otpMode;
  $('#cp2').required = otpMode;
  $('#cpWrap').firstChild.textContent = lupa ? 'Password baru' : 'Password';
  $('#cp').autocomplete = otpMode ? 'new-password' : 'current-password';
  $('#cLinks').hidden = reg;
  $('#cLupa').hidden = m !== 'masuk';
  $('#cLupaBack').hidden = !lupa;
  if (!keep) otpStep(false);
  $('#chatAuthBtn').textContent = authBtnText();
  $('#chatAuthErr').textContent = '';
  chatCapSync(); if (chatCap) chatCap.refresh();
  $('#chatAuthHint').textContent = reg
    ? 'Username 3–20 karakter (huruf, angka, _). Daftar wajib verifikasi email dengan kode OTP (satu email untuk satu akun). Lupa password? Reset lewat OTP email di tab Masuk.'
    : lupa
      ? 'Masukkan email akunmu dan password baru. Kode OTP dikirim ke email itu. Hanya akun yang didaftarkan dengan email yang bisa direset.'
      : 'Masuk cukup username + password, tanpa OTP. Belum punya akun? Pilih Daftar.';
}
function setReply(m) {
  replyTo = m;
  $('#replyBar').hidden = !m;
  if (m) $('#replyTxt').innerHTML = `Membalas <b>${esc(m.nama)}</b>: ${esc(m.teks)}`;
}
function chatReset() {
  clearTimeout(chatTimer); chatTimer = 0;
  chatLast = 0;
  $('#chatList').innerHTML = '';
  setReply(null); $('#stkPanel').hidden = true; $('#sugg').hidden = true;
}
async function openChat() {
  const dlg = $('#chatDlg');
  if (!dlg.open) dlg.showModal();
  chatReset();
  if (chat && !isOwner()) { try { await refreshMe(); if (chat) loadPps([{ uid: chat.uid, pv: chat.pv }]); } catch (e) { /* offline: poll akan menampilkan error */ } }
  chatView();
  if (!$('#chatRoom').hidden) { chatPoll(); $('#cm').focus(); }
  else $('#cu').focus();
}
function closeChat() { $('#chatDlg').close(); }
$('#chatBtn').onclick = () => { location.hash = '#globalchat'; };
$('#chatClose').onclick = closeChat;
$('#chatDlg').addEventListener('close', () => { clearTimeout(chatTimer); chatTimer = 0; if (location.hash === '#globalchat') { history.replaceState(null, '', '#'); route(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#chatDlg').open && !$('#chatRoom').hidden) chatPoll(); });
$('#chatGuest').onclick = () => {
  if (location.hash === '#globalchat') { chatGuest = true; chatReset(); chatView(); chatPoll(); }
  else closeChat();   // dibuka dari fitur lain (komentar, upload, dst): tutup saja, tetap bisa melihat
};
$('#guestLogin').onclick = () => { if (typeof loginGo === 'function') loginGo('Masuk atau daftar dulu untuk chat.'); else { chatGuest = false; chatReset(); chatView(); } };
$('#chatGoLogin').onclick = () => { if (typeof loginGo === 'function') loginGo('Masuk atau daftar dulu untuk chat.'); };
$('#tabMasuk').onclick = () => setChatMode('masuk');
$('#tabDaftar').onclick = () => setChatMode('daftar');

$('#chatAuthForm').onsubmit = async e => {
  e.preventDefault();
  const err = $('#chatAuthErr'), btn = $('#chatAuthBtn');
  const u = $('#cu').value.trim(), p = $('#cp').value;
  err.textContent = '';
  chatCapSync();
  if (chatCap && (chatMode === 'masuk' || (chatMode === 'daftar' && !otpSent))) { const m = chatCap.cek(); if (m) { err.textContent = m; return; } }
  btn.disabled = true;
  try {
    let r;
    if (chatMode === 'masuk') {
      r = await rpc('chat_masuk', { p_username: u, p_password: p }); // masuk biasa: tanpa OTP
    } else {
      const lupa = chatMode === 'lupa';
      const mail = $('#ce').value.trim().toLowerCase();
      if (!otpSent) {
        // Langkah 1: cek data, lalu kirim kode OTP ke email
        if (p !== $('#cp2').value) { err.textContent = 'Kedua password tidak sama.'; return; }
        if (p.length < 6) { err.textContent = CHAT_ERR.password_pendek; return; }
        if (!MAIL_RE.test(mail)) { err.textContent = CHAT_ERR.email_tidak_valid; return; }
        const c = lupa ? await rawRpc('chat_cek_lupa', { p_email: mail }) : await rawRpc('chat_cek_daftar', { p_username: u, p_email: mail });
        if (c.error) { err.textContent = CHAT_ERR[c.error] || 'Gagal. Coba lagi.'; return; }
        await sendOtp(mail);
        return;
      }
      // Langkah 2: verifikasi kode, lalu buat akun / ganti sandi (token OTP dibuang setelah dipakai)
      const tok = await verifyOtp(mail);
      if (!tok) return;
      r = lupa
        ? await rawRpc('chat_reset_sandi', { p_email: mail, p_password: p }, tok)
        : await rawRpc('chat_daftar_otp', { p_username: u, p_password: p, p_email: mail }, tok);
    }
    if (r.error) { err.textContent = CHAT_ERR[r.error] || 'Gagal. Coba lagi.'; return; }
    otpStep(false);
    saveChat(r);
    try { await refreshMe(); } catch (x) {}
    $('#chatAuthForm').reset();
    chatReset(); chatView();
    if (chat) loadPps([{ uid: chat.uid, pv: chat.pv }]);
    chatPoll(); $('#cm').focus();
  } catch (x) { err.textContent = chatMsg(x); }
  finally { btn.disabled = false; }
};

$('#cResend').onclick = async () => {
  const err = $('#chatAuthErr'); err.textContent = '';
  $('#cResend').disabled = true;
  try { if (!await sendOtp($('#ce').value.trim().toLowerCase())) resendCd(RESEND_SEC); }
  catch (x) { err.textContent = chatMsg(x); resendCd(RESEND_SEC); }
};
$('#cBack').onclick = () => { $('#chatAuthErr').textContent = ''; otpStep(false); $(chatMode === 'lupa' ? '#ce' : '#cu').focus(); };
$('#cLupa').onclick = () => setChatMode('lupa');
$('#cLupaBack').onclick = () => setChatMode('masuk');

$('#chatOut').onclick = async () => {
  const t = chat && chat.token;
  saveChat(null); chatReset(); chatView(); $('#cu').focus();
  try { await rpc('chat_keluar', { p_token: t }); } catch (e) {}
};

/* ----- daftar pesan ----- */
const fmtTime = iso => {
  const d = new Date(iso), now = new Date();
  const jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  return d.toDateString() === now.toDateString() ? jam : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) + ' ' + jam;
};
function addMessages(list) {
  if (!list.length) return;
  const box = $('#chatList');
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const empty = box.querySelector('.chat-empty'); if (empty) empty.remove();
  const owner = isOwner(), pps = [];
  for (const m of list) {
    if (m.id <= chatLast) continue;
    chatLast = m.id;
    if (!m.o) chatNames.add(m.username);
    pps.push({ uid: m.uid, pv: m.pv });
    const el = document.createElement('div');
    el.className = 'msg-row' + (m.mine ? ' mine' : '');
    el.dataset.id = m.id; el.dataset.u = m.username; el.dataset.t = m.stiker ? '[stiker]' : String(m.isi).slice(0, 80);
    const quote = m.balas_nama ? `<div class="quote" data-to="${+m.balas_ke || 0}"><b>${esc(m.balas_nama)}</b><span>${esc(m.balas_teks || '')}</span></div>` : '';
    const body = m.stiker && /^s\d{2,3}$/.test(m.stiker)
      ? `<img class="stk" src="img/stiker/${m.stiker}.jpg" alt="Stiker" loading="lazy" onerror="this.replaceWith(document.createTextNode('[stiker]'))">`
      : m.stiker && /^[pt]\d{1,9}$/.test(m.stiker)
        ? `<img class="stk stk-lazy" data-sk="${m.stiker}" alt="Stiker" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`
        : `<p>${fmtText(m.isi)}</p>`;
    el.innerHTML = avaHtml(m.uid, m.username) +
      `<div class="msg${mentionsMe(m.isi) ? ' mention' : ''}"><div class="msg-meta"><button type="button" class="nm-btn" data-tag="${esc(m.o ? 'mochilyn' : m.username)}">${nameHtml(m.username, m.role)}</button><time>${esc(fmtTime(m.created_at))}</time></div>` +
      `${quote}${body}<div class="msg-act"><button type="button" class="msg-btn" data-a="reply">Balas</button>` +
      (!m.mine && (chat || owner) ? '<button type="button" class="msg-btn" data-a="dm">DM</button>' : '') +
      (!m.mine && canManage(m.role) ? '<button type="button" class="msg-btn" data-a="atur">Role</button>' : '') +
      (m.mine || owner ? '<button type="button" class="msg-btn del" data-a="del">Hapus</button>' : '') + '</div></div>';
    box.appendChild(el);
  }
  loadPps(pps);
  if (typeof stkHydrate === 'function') stkHydrate();
  if (stick) box.scrollTop = box.scrollHeight;
}
function insertTag(name) {
  const i = $('#cm'), v = i.value;
  i.value = (v && !/\s$/.test(v) ? v + ' ' : v) + '@' + name + ' ';
  i.focus();
}
$('#chatList').onclick = async e => {
  const row = e.target.closest('.msg-row'); if (!row) return;
  const q = e.target.closest('.quote');
  if (q) {
    const t = $(`#chatList .msg-row[data-id="${+q.dataset.to}"]`);
    if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1200); }
    return;
  }
  const nb = e.target.closest('.nm-btn'); if (nb) return insertTag(nb.dataset.tag);
  const b = e.target.closest('.msg-btn'); if (!b) return;
  if (b.dataset.a === 'reply') { setReply({ id: +row.dataset.id, nama: row.dataset.u, teks: row.dataset.t }); $('#cm').focus(); }
  else if (b.dataset.a === 'atur') openAtur(row.dataset.u);
  else if (b.dataset.a === 'dm' && typeof openDm === 'function') openDm(row.dataset.u);
  else if (b.dataset.a === 'del') {
    if (!(await konfirm('Hapus pesan ini?'))) return;
    try {
      const r = await rpc('chat_hapus', { p_token: tokenNow(), p_id: +row.dataset.id });
      if (r.error) throw new Error(r.error);
      row.remove();
    } catch (x) { kabar('Gagal menghapus pesan.'); }
  }
};

async function chatPoll() {
  clearTimeout(chatTimer);
  if (chatPolling || !$('#chatDlg').open || $('#chatRoom').hidden) return;
  chatPolling = true;
  const first = chatLast === 0;
  try {
    if (!document.hidden) {
      const r = await rpc('chat_baca', { p_token: tokenNow(), p_after: chatLast });
      if (r.error) { // sesi habis
        saveChat(null); chatReset(); chatView();
        $('#chatAuthErr').textContent = CHAT_ERR[r.error];
        return;
      }
      addMessages(r.pesan);
      if (isOwner() && r.opv) loadPps([{ uid: 0, pv: r.opv }]);
      if (first && !r.pesan.length) $('#chatList').innerHTML = '<p class="chat-empty">Belum ada pesan. Mulai obrolannya!</p>';
      $('#chatErr').textContent = '';
    }
  } catch (x) {
    $('#chatErr').textContent = chatMsg(x);
  } finally {
    chatPolling = false;
    if ($('#chatDlg').open && !$('#chatRoom').hidden) chatTimer = setTimeout(chatPoll, document.hidden ? 8000 : 3000);
  }
}

/* ----- kirim: teks, balasan, stiker ----- */
async function sendChat(isi, stiker) {
  if (!chat && !isOwner()) return;   // tamu tidak bisa kirim
  $('#chatErr').textContent = '';
  try {
    const r = await rpc('chat_kirim', { p_token: tokenNow(), p_isi: isi, p_balas: replyTo ? replyTo.id : null, p_stiker: stiker || null });
    if (r.error) {
      if (r.error === 'sesi_habis' && !isOwner()) { saveChat(null); chatReset(); chatView(); $('#chatAuthErr').textContent = CHAT_ERR.sesi_habis; return false; }
      $('#chatErr').textContent = errTxt(r); return false;
    }
    setReply(null); chatPoll();
    if (r.id && /(^|[^A-Za-z0-9_])@flery(?![A-Za-z0-9_])/i.test(isi || '')) {   // v241: tag @flery -> Flery (AI) membalas di Chat Global
      rpc('ml_flery', { p_token: tokenNow(), p_id: r.id }).then(() => { setTimeout(chatPoll, 4000); }).catch(() => {});
    }
    return true;
  } catch (x) { $('#chatErr').textContent = chatMsg(x); return false; }
}
$('#chatForm').onsubmit = async e => {
  e.preventDefault();
  const inp = $('#cm'), btn = $('#chatSend'), isi = inp.value.trim();
  if (!isi) return;
  btn.disabled = true;
  if (await sendChat(isi, null)) inp.value = '';
  btn.disabled = false; $('#sugg').hidden = true; inp.focus();
};
$('#replyX').onclick = () => setReply(null);

$('#stkPanel').innerHTML = STIKER.map((c, i) => `<button type="button" data-s="${c}" aria-label="Stiker ${i + 1}"><img src="img/stiker/${c}.jpg" alt="Stiker ${i + 1}" loading="lazy"></button>`).join('');
$('#stkBtn').onclick = () => { $('#stkPanel').hidden = !$('#stkPanel').hidden; $('#sugg').hidden = true; };
$('#stkPanel').onclick = async e => {
  const b = e.target.closest('button[data-s]'); if (!b) return;
  $('#stkPanel').hidden = true;
  await sendChat('', b.dataset.s);
};

/* saran tag saat mengetik @ */
$('#cm').addEventListener('input', () => {
  const i = $('#cm'), sg = $('#sugg');
  const m = i.value.slice(0, i.selectionStart).match(/(^|\s)@([A-Za-z0-9_]{0,20})$/);
  if (!m) { sg.hidden = true; return; }
  const q = m[2].toLowerCase();
  const pool = [...new Set(['mochilyn', 'flery', ...chatNames])].filter(n => n.toLowerCase().startsWith(q) && n.toLowerCase() !== q).slice(0, 5);
  sg.innerHTML = pool.map(n => `<button type="button" data-n="${esc(n)}">@${esc(n)}</button>`).join('');
  sg.hidden = !pool.length;
});
$('#sugg').onclick = e => {
  const b = e.target.closest('button[data-n]'); if (!b) return;
  const i = $('#cm'), pos = i.selectionStart;
  const before = i.value.slice(0, pos).replace(/@[A-Za-z0-9_]{0,20}$/, '@' + b.dataset.n + ' ');
  i.value = before + i.value.slice(pos);
  $('#sugg').hidden = true; i.focus();
};

/* ----- atur pengguna: role + blokir (Owner, SubOwner, Admin, Editor sesuai tingkatnya) ----- */
function openAtur(u) {
  const d = dlg('aturDlg', `<h2>@${esc(u)}</h2><p class="hint" id="aturInfo">Memuat…</p>
    <div class="fld"><span>Pilih role (ketuk untuk langsung mengubah)</span><div class="role-chips" id="aturChips"></div></div>
    <div class="atur-btns"><button type="button" class="btn" data-a="blokir" disabled>Blokir 10 menit</button><button type="button" class="btn ghost" data-a="buka_blokir" disabled>Buka blokir</button></div>
    <p class="err" id="aturErr" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="aturX">Tutup</button></div>`);
  $('#aturX').onclick = () => d.close();
  let cur = null;
  const show = r => {
    cur = r;
    const ok = canManage(r.role), opts = assignable();
    $('#aturInfo').textContent = `Role: ${roleNama(r.role)} · ${r.blokir > 0 ? 'Diblokir, sisa sekitar ' + r.blokir + ' menit' : 'Tidak diblokir'}${ok ? '' : ' · di luar wewenangmu'}`;
    $('#aturChips').innerHTML = opts.map(x => `<button type="button" class="role-chip${x === r.role ? ' on' : ''}" data-r="${x}"${ok ? '' : ' disabled'}>${ROLE_NAME[x]}</button>`).join('') || '<small>Tidak ada role yang bisa kamu berikan.</small>';
    d.querySelectorAll('button[data-a]').forEach(b => { b.disabled = !ok; });
    d.querySelector('[data-a="buka_blokir"]').disabled = !ok || r.blokir <= 0;
  };
  const call = async (aksi, nilai) => {
    try {
      const r = await (isOwner()
        ? rpc('chat_owner_atur', { p_username: u, p_aksi: aksi, p_nilai: nilai || null })
        : rpc('chat_atur', { p_token: chat && chat.token, p_username: u, p_aksi: aksi, p_nilai: nilai || null }));
      if (r.error) throw new Error(r.error);
      $('#aturErr').textContent = ''; show(r);
    } catch (x) { $('#aturErr').textContent = CHAT_ERR[String(x.message)] || 'Gagal. Pastikan chat-v3-setup.sql sudah dijalankan.'; }
  };
  d.onclick = e => {
    const rc = e.target.closest('button[data-r]');
    if (rc && cur) { if (rc.dataset.r !== cur.role) call('role', rc.dataset.r); return; }
    const b = e.target.closest('button[data-a]'); if (!b || !cur) return;
    if (b.dataset.a === 'blokir') call('blokir', '10');
    else call('buka_blokir');
  };
  call('info');
}

/* ----- foto profil: member dikompres kecil, owner asli ----- */
function compressImg(file, size = 96, q = 0.72) {
  return new Promise((ok, no) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size);
      const s = Math.min(img.width, img.height);
      x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('baca')); };
    img.src = u;
  });
}
const readDataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('baca')); r.readAsDataURL(f); });
function openPp() {
  const owner = isOwner(), uid = myUid(), adv = owner || myRank() >= 3, GMAX = (owner ? 1.2 : 3) * 1024 * 1024, DLIM = owner ? 1700000 : 4300000;
  const d = dlg('ppDlg', `<h2>Foto profil</h2><div class="pp-prev"><span class="ava big" data-uid="x" id="ppPrev">${avaInner(uid, myName())}</span></div>
    <p class="hint">${owner ? 'Boleh GIF / foto gerak. Otomatis dikompres sampai maksimal 1,2 MB.' : adv ? 'Boleh GIF / foto gerak (maks 3 MB). Foto diunggah ke CDN Zass.' : 'Foto otomatis dikecilkan (512 px) lalu diunggah ke CDN Zass. (GIF / foto gerak untuk Admin ke atas.)'}</p>
    <label class="fld">Pilih foto<input type="file" id="ppFile" accept="image/*"></label><p class="err" id="ppErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="ppDel">Hapus foto</button><button type="button" class="btn ghost" id="ppX">Tutup</button><button type="button" class="btn" id="ppSave" disabled>Simpan</button></div>
    <div class="ring-ed"><b>Warna bulatan foto</b>
      <div class="role-chips" id="rgSw">${(window.RING_PALET || []).map(c => `<button type="button" class="rg-sw" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div>
      ${adv ? `<div class="role-chips" id="rgMode"><button type="button" class="role-chip" data-m="s">Solid</button><button type="button" class="role-chip" data-m="g">Gradasi</button><button type="button" class="role-chip" data-m="a">Berputar</button><button type="button" class="role-chip" data-m="r">Pelangi</button></div>
      <div class="rg-cols" id="rgCols"><input type="color" id="rgC0" aria-label="Warna 1"><input type="color" id="rgC1" aria-label="Warna 2"><input type="color" id="rgC2" aria-label="Warna 3"><label class="chk"><input type="checkbox" id="rgThree"> Warna ke-3</label></div>` : '<small class="hint">Warna bebas (RGB), gradasi, animasi, dan pelangi untuk Admin ke atas.</small>'}
      <p class="err" id="rgErr" role="alert"></p>
      <div class="row"><button type="button" class="btn ghost" id="rgDel">Hapus warna</button><button type="button" class="btn" id="rgSave">Simpan warna</button></div></div>`);
  const err = t => { $('#ppErr').textContent = t; };
  let data = null;
  $('#ppX').onclick = () => d.close();
  $('#ppFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    err('');
    try {
      if (adv && f.type === 'image/gif') {
        data = f.size <= GMAX ? await readDataUrl(f) : await gifShrink(f, GMAX, t => err(t));
        err('');
      } else if (adv && f.type === 'image/webp' && f.size <= GMAX) data = await readDataUrl(f);
      else if (owner) {
        if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) throw new Error('tipe');
        if (f.size > 2 * 1024 * 1024) throw new Error('besar');
        data = await readDataUrl(f);
      } else data = await compressImg(f, owner ? (adv ? 192 : 96) : 512, owner ? (adv ? 0.82 : 0.72) : 0.86);
      if (data.length > DLIM) throw new Error('besar');
      $('#ppPrev').innerHTML = `<img src="${data}" alt="">`; $('#ppSave').disabled = false;
    } catch (x) {
      data = null; $('#ppSave').disabled = true;
      const m = String(x.message);
      err(m === 'besar' ? 'Ukuran maksimal 2 MB.' : m === 'tipe' ? 'Format harus JPG, PNG, WebP, atau GIF.'
        : m === 'gif_dukung' ? 'Browser ini belum bisa mengompres GIF. Pakai GIF yang sudah ≤ 1,2 MB.'
        : m === 'gif_besar' ? 'GIF tidak bisa dikecilkan sampai 1,2 MB. Pakai GIF yang lebih pendek.' : 'Gambar tidak bisa dibaca.');
    }
  };
  const save = async v => {
    try {
      if (!owner && v && /^data:/.test(v)) {   // v319: akun biasa -> unggah ke CDN Zass, database hanya menyimpan link-nya
        err('Mengunggah ke CDN Zass…');
        const bl = await (await fetch(v)).blob();
        v = await esrUpload(bl, 'pp.' + (bl.type === 'image/gif' ? 'gif' : bl.type === 'image/webp' ? 'webp' : 'jpg'));
        err('');
      }
      const r = owner ? await rpc('chat_owner_set_pp', { p_data: v }) : await rpc('chat_set_pp', { p_token: chat.token, p_data: v });
      if (r.error) throw new Error(r.error);
      ppCache[uid] = { pv: r.pv, src: v ? await toBlobUrl(v) : '' };
      if (!owner && chat) chat.pv = r.pv;
      document.querySelectorAll(`.ava[data-uid="${uid}"]`).forEach(el => { el.innerHTML = avaInner(uid, myName()); });
      paintMyAva(); d.close();
    } catch (x) { err(x.userMsg || CHAT_ERR[String(x.message)] || 'Gagal menyimpan foto. Pastikan chat-v2-setup.sql dan cdn-profil-setup.sql sudah dijalankan.'); }
  };
  $('#ppSave').onclick = () => data && save(data);
  $('#ppDel').onclick = () => save('');

  /* ---- warna bulatan ---- */
  const RG = { m: 's', c: ['#ff4fa3', '#7c4dff', '#00b8d9'], three: false };
  const cur = typeof ringGet === 'function' ? ringGet(uid) : '';
  if (cur) { RG.m = cur[0]; if (cur !== 'r') { const cs = cur.slice(2).split(','); cs.forEach((c, i) => { RG.c[i] = c; }); RG.three = cs.length > 2; } }
  const str = () => RG.m === 'r' ? 'r' : RG.m === 's' ? 's:' + RG.c[0] : RG.m + ':' + RG.c.slice(0, RG.three ? 3 : 2).join(',');
  const rgPaint = () => {
    d.querySelectorAll('#rgSw .rg-sw').forEach(b => b.classList.toggle('on', RG.m === 's' && b.dataset.c === RG.c[0]));
    if (adv) {
      d.querySelectorAll('#rgMode [data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === RG.m));
      ['0', '1', '2'].forEach(i => { $('#rgC' + i).value = RG.c[+i]; });
      $('#rgC1').hidden = RG.m === 's' || RG.m === 'r'; $('#rgC2').hidden = !RG.three || RG.m === 's' || RG.m === 'r'; $('#rgC0').hidden = RG.m === 'r';
      $('#rgThree').parentNode.hidden = RG.m === 's' || RG.m === 'r'; $('#rgThree').checked = RG.three;
    }
    ringApply($('#ppPrev'), str());
  };
  $('#rgSw').onclick = e => { const b = e.target.closest('.rg-sw'); if (!b) return; RG.m = 's'; RG.c[0] = b.dataset.c; rgPaint(); };
  if (adv) {
    $('#rgMode').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; RG.m = b.dataset.m; rgPaint(); };
    ['0', '1', '2'].forEach(i => { $('#rgC' + i).oninput = ev => { RG.c[+i] = ev.target.value; ringApply($('#ppPrev'), str()); d.querySelectorAll('#rgSw .rg-sw').forEach(b => b.classList.remove('on')); }; });
    $('#rgThree').onchange = ev => { RG.three = ev.target.checked; rgPaint(); };
  }
  if (cur) rgPaint(); else { ringApply($('#ppPrev'), ''); rgPaint(); ringApply($('#ppPrev'), ''); }
  const rgSave = async v => {
    $('#rgErr').textContent = '';
    try {
      const r = owner ? await rpc('chat_owner_set_ring', { p_ring: v }) : await rpc('chat_set_ring', { p_token: chat.token, p_ring: v });
      if (r.error) throw new Error(r.error);
      if (typeof ringSet === 'function') ringSet(uid, r.ring || '');
      if (typeof kabar === 'function') kabar(v ? 'Warna bulatan tersimpan ✓' : 'Warna bulatan dihapus');
      if (!v) ringApply($('#ppPrev'), '');
    } catch (x) { $('#rgErr').textContent = CHAT_ERR[String(x.message)] || 'Gagal menyimpan warna. Pastikan chat-v4-setup.sql sudah dijalankan.'; }
  };
  $('#rgSave').onclick = () => rgSave(str());
  $('#rgDel').onclick = () => rgSave('');
}
$('#chatPp').onclick = openPp;

/* ----- role Editor dari pembelian Alight Motion / CapCut Premium ----- */
async function claimEditor(kode) {
  if (!chat) return 'Mau role [Editor]? Masuk dulu di Chat, lalu buka Pesanan saya dan tekan Klaim Editor.';
  try {
    const r = await rpc('chat_klaim_editor', { p_token: chat.token, p_kode: kode });
    if (r.error) return CLAIM_ERR[r.error] || 'Gagal mengklaim. Coba lagi.';
    chat.role = r.role;
    return r.sudah ? 'Pesanan ini sudah pernah diklaim untuk akunmu.' : `Role [Editor] aktif untuk @${chat.username}! 🎉`;
  } catch (x) { return 'Gagal mengklaim. Pastikan chat-v2-setup.sql sudah dijalankan.'; }
}

/* ---------- Aplikasi Premium (lihat premium-setup.sql) ---------- */
const LKEY = 'harga_premium_orders', DKEY = 'harga_device';
const PERR = {
  jumlah_tidak_valid: 'Jumlah tidak valid.', perangkat_tidak_valid: 'Muat ulang halaman lalu coba lagi.',
  paket_tidak_ada: 'Paket ini sedang tidak tersedia.', stok_kurang: 'Stok tidak cukup.',
  terlalu_sering: 'Terlalu sering membuat pesanan. Coba lagi beberapa menit lagi.', sedang_ramai: 'Sedang ramai. Coba lagi sebentar.',
  api_key_kosong: 'Pembayaran belum diaktifkan oleh owner.', koneksi_gagal: 'QRIS belum bisa dibuat. Coba lagi sebentar.',
  api_menolak: 'QRIS belum bisa dibuat. Coba lagi sebentar.', respon_bukan_json: 'QRIS belum bisa dibuat. Coba lagi sebentar.',
  respon_tidak_dikenal: 'QRIS belum bisa dibuat. Coba lagi sebentar.'
};
const STATUS_TXT = { menunggu: 'Menunggu bayar', lunas: 'Lunas', kadaluarsa: 'Kedaluwarsa', batal: 'Dibatalkan', perlu_refund: 'Perlu refund' };
let prem = null, payTimer = 0, payTick = 0, payTok = 0, memDevice = '';
const rupiah = n => 'Rp ' + Number(n).toLocaleString('id-ID');

function randId() {
  try { const a = new Uint8Array(12); crypto.getRandomValues(a); return [...a].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch (e) { return String(Math.random()).slice(2) + String(Date.now()); }
}
function deviceId() {
  try { let d = localStorage.getItem(DKEY); if (!d) { d = randId(); localStorage.setItem(DKEY, d); } return d; } catch (e) {}
  return memDevice || (memDevice = randId());
}
const readOrders = () => { try { return JSON.parse(localStorage.getItem(LKEY) || '[]'); } catch (e) { return []; } };
const writeOrders = a => { try { localStorage.setItem(LKEY, JSON.stringify(a.slice(0, 30))); } catch (e) {} };

function buildTxt(o) {
  const L = ['PESANAN ' + String(o.produk).toUpperCase(), '', 'Paket   : ' + o.paket, 'Jumlah  : ' + o.qty, 'Total   : ' + rupiah(o.total),
    'Kode    : ' + o.kode, 'Tanggal : ' + new Date(o.waktu || Date.now()).toLocaleString('id-ID'), ''];
  o.pesan.forEach((p, i) => L.push('--- ' + (o.pesan.length > 1 ? 'Pesan ' + (i + 1) : 'Pesan') + ' ---', p, ''));
  L.push('Simpan file ini baik-baik. Jangan dibagikan ke orang lain.');
  return L.join('\r\n');
}
const fileName = o => String(o.produk + '-' + o.paket).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + String(o.kode).slice(0, 8) + '.txt';
function saveFile(name, txt) {
  const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function rememberOrder(o, saved) {
  const all = readOrders(), old = all.find(x => x.kode === o.kode) || {};
  const rest = all.filter(x => x.kode !== o.kode);
  rest.unshift({ kode: o.kode, produk: o.produk, paket: o.paket, qty: o.qty, total: o.total, waktu: o.waktu || old.waktu, status: o.status,
    txt: o.pesan ? buildTxt(o) : old.txt, saved: saved || old.saved || false });
  writeOrders(rest);
}

/* dialog sederhana: dibuat sekali per id, isinya diganti */
function dlg(id, html, cls) {
  let d = document.getElementById(id);
  if (!d) { d = document.createElement('dialog'); d.id = id; document.body.appendChild(d); d.addEventListener('close', () => d.onDlgClose && d.onDlgClose()); }
  d.className = cls || ''; d.onDlgClose = null; d.innerHTML = html;
  if (!d.open) d.showModal();
  return d;
}
const closeDlg = id => { const d = document.getElementById(id); if (d && d.open) d.close(); };

async function loadPrem() { const r = await rpc('premium_katalog', {}); if (!Array.isArray(r)) throw new Error('bad'); prem = r; }
async function viewPremium(h) {
  document.title = 'Aplikasi Premium';
  if (!useDb) { app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Butuh Supabase</h2><p>Aplikasi Premium memakai database. Isi dulu SUPABASE_URL dan SUPABASE_ANON_KEY di config.js.</p></section>'; return; }
  app.innerHTML = '<p class="note">Memuat…</p>';
  try { await loadPrem(); } catch (e) {
    if (location.hash !== h) return;
    app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Aplikasi Premium belum aktif</h2><p>Jalankan premium-setup.sql di Supabase (SQL Editor), lalu muat ulang halaman.</p></section>'; return;
  }
  if (location.hash !== h) return;
  drawPremium();
}
function drawPremium() {
  const m = location.hash.match(/^#premium\/([\w-]+)$/);
  const pr = m && prem.find(x => x.kode === m[1]);
  pr ? drawProduk(pr) : drawPremiumHome();
}
async function reloadPrem() { try { await loadPrem(); } catch (e) {} if (/^#premium/.test(location.hash)) drawPremium(); }

function logoHtml(p) {
  const ini = esc(p.nama.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase());
  return `<span class="logo"><i>${ini}</i>${p.logo ? `<img src="${esc(p.logo)}" alt="" onerror="this.remove()">` : ''}</span>`;
}
function drawPremiumHome() {
  const owner = isOwner();
  app.innerHTML = `<a class="back" href="#">Menu utama</a><div class="prem-head"><h1>Aplikasi Premium</h1><button type="button" class="mini" id="myOrders">Pesanan saya</button></div>
    ${owner ? '<div class="owner-bar"><button type="button" class="mini" id="cfgBtn">Pembayaran (API key)</button><button type="button" class="mini" id="logBtn">Riwayat pesanan</button><button type="button" class="mini" id="addProd">+ Tambah produk</button></div>' : ''}
    <nav class="tiles">${prem.map(p => {
      const ak = p.paket.filter(k => k.aktif), stok = ak.reduce((a, k) => a + k.stok, 0), dari = ak.length ? Math.min(...ak.map(k => k.harga)) : null;
      return `<a class="tile prem-tile${p.aktif ? '' : ' off'}" href="#premium/${esc(p.kode)}">${logoHtml(p)}<span class="tile-name">${esc(p.nama)}${p.aktif ? '' : ' (tersembunyi)'}</span><span class="tile-sub">${dari ? 'Mulai ' + rupiah(dari) : 'Belum ada paket'}</span><span class="tile-count">${stok > 0 ? 'Stok ' + stok : 'Stok habis'}</span></a>`;
    }).join('') || '<p class="note">Belum ada produk.</p>'}</nav>`;
  $('#myOrders').onclick = openMyOrders;
  if (owner) { $('#cfgBtn').onclick = openCfg; $('#logBtn').onclick = openLog; $('#addProd').onclick = () => produkDialog(null); }
}
function drawProduk(pr) {
  const owner = isOwner();
  document.title = pr.nama + ' – MochiLyn';
  app.innerHTML = `<a class="back" href="#premium">Aplikasi Premium</a><div class="prem-title">${logoHtml(pr)}<h1>${esc(pr.nama)}</h1></div>
    ${owner ? `<div class="owner-bar"><button type="button" class="mini" id="addPkt">+ Tambah paket</button><button type="button" class="mini" id="editProd">🖼 Ubah produk</button><button type="button" class="mini" id="togProd">${pr.aktif ? 'Sembunyikan produk' : 'Tampilkan produk'}</button></div>` : ''}
    <div id="plist">${pr.paket.map(k => `<article class="item pkt${k.aktif ? '' : ' off'}"><h3>${esc(k.label)}${k.aktif ? '' : ' <small>(tersembunyi)</small>'}</h3>
      <div class="stickers"><div class="sticker"><b>${rupiah(k.harga)}</b><span>${k.stok > 0 ? 'Stok ' + k.stok : 'Stok habis'}</span></div></div>
      <div class="pkt-act">${k.aktif && k.stok > 0 ? `<button type="button" class="btn" data-act="buy" data-id="${k.id}">Beli 1</button><button type="button" class="btn ghost" data-act="custom" data-id="${k.id}">Kustom</button>` : '<button type="button" class="btn ghost" disabled>Tidak tersedia</button>'}</div>
      ${owner ? `<div class="owner-actions"><button type="button" class="mini" data-act="edit" data-id="${k.id}">Ubah</button><button type="button" class="mini" data-act="stok" data-id="${k.id}">Stok</button></div>` : ''}</article>`).join('') || '<p class="note">Belum ada paket.</p>'}</div>`;
  $('#plist').onclick = e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const k = pr.paket.find(x => String(x.id) === b.dataset.id); if (!k) return;
    ({ buy: () => startBuy(pr, k, 1), custom: () => openQty(pr, k), edit: () => openPkt(pr, k), stok: () => openStok(pr, k) })[b.dataset.act]();
  };
  if (owner) {
    $('#addPkt').onclick = () => openPkt(pr, null);
    $('#editProd').onclick = () => produkDialog(pr);
    $('#togProd').onclick = async () => { try { await api(`/rest/v1/premium_produk?id=eq.${pr.id}`, { method: 'PATCH', body: { aktif: !pr.aktif } }); reloadPrem(); } catch (e) { kabar('Gagal. Login owner lagi.'); } };
  }
}

/* ----- beli: jumlah kustom ----- */
function openQty(pr, k) {
  const max = Math.min(k.stok, 100);
  const d = dlg('qtyDlg', `<form id="qtyForm"><h2>${esc(pr.nama)}</h2><p class="hint">${esc(k.label)} · ${rupiah(k.harga)} per akun · stok ${k.stok}</p>
    <label class="fld">Jumlah<div class="stepper"><button type="button" class="mini" id="qm" aria-label="Kurangi">−</button><input id="qn" type="number" inputmode="numeric" min="1" max="${max}" value="1" required><button type="button" class="mini" id="qp" aria-label="Tambah">+</button></div></label>
    <p class="qty-total">Total: <b id="qt"></b></p><div class="row"><button type="button" class="btn ghost" id="qc">Batal</button><button class="btn">Bayar</button></div></form>`);
  const n = () => Math.min(max, Math.max(1, parseInt($('#qn').value, 10) || 1));
  const upd = () => { $('#qt').textContent = rupiah(n() * k.harga); };
  $('#qm').onclick = () => { $('#qn').value = Math.max(1, n() - 1); upd(); };
  $('#qp').onclick = () => { $('#qn').value = Math.min(max, n() + 1); upd(); };
  $('#qn').oninput = upd; $('#qc').onclick = () => d.close(); upd();
  $('#qtyForm').onsubmit = e => { e.preventDefault(); const q = n(); d.close(); startBuy(pr, k, q); };
}

/* ----- bayar ----- */
function stopPay() { clearTimeout(payTimer); clearInterval(payTick); payTimer = payTick = 0; payTok++; }
function payView(html) { const d = dlg('payDlg', html, 'pay'); d.onDlgClose = stopPay; return d; }
const payClose = '<div class="row"><button type="button" class="btn ghost" id="pclose">Tutup</button></div>';
const bindClose = () => { const b = $('#pclose'); if (b) b.onclick = () => closeDlg('payDlg'); };

/* v17: pilih cara bayar (Saldo Mochi / QRIS) ada di saldo.js */
function startBuy(pr, k, qty) { return typeof saldoPilihBayar === 'function' ? saldoPilihBayar(pr, k, qty) : startBuyQris(pr, k, qty); }
async function startBuyQris(pr, k, qty) {
  stopPay(); const tok = payTok;
  payView('<h2>Membuat QRIS…</h2><p class="note">Mohon tunggu sebentar.</p>');
  try {
    const o = await rpc('premium_buat_order', { p_paket: k.id, p_qty: qty, p_device: deviceId(), p_token: chat ? chat.token : null });
    if (tok !== payTok) return;
    if (o.error) {
      const extra = o.error === 'stok_kurang' ? ` Sisa ${o.stok}.` : '';
      payView(`<h2>Belum bisa dibuat</h2><p class="err">${esc((PERR[o.error] || 'Gagal. Coba lagi.') + extra)}</p>${o.detail ? `<p class="hint">Info teknis: ${esc(o.detail)}</p>` : ''}${payClose}`);
      bindClose(); reloadPrem(); return;
    }
    showOrder(o); reloadPrem();
  } catch (e) { if (tok === payTok) { payView(`<h2>Gagal membuat pesanan</h2><p class="err">Coba lagi sebentar.</p><p class="hint">Info teknis: ${esc(String(e && e.message || e).slice(0, 240))}</p>${payClose}`); bindClose(); } }
}
async function openOrder(kode) {
  stopPay(); const tok = payTok;
  payView('<h2>Memeriksa pesanan…</h2><p class="note">Mohon tunggu.</p>');
  try { const o = await rpc('premium_cek_order', { p_kode: kode }); if (tok !== payTok) return; if (o.error) throw new Error(); showOrder(o); }
  catch (e) { if (tok === payTok) { payView(`<h2>Gagal memeriksa</h2><p class="err">Coba lagi sebentar.</p>${payClose}`); bindClose(); } }
}
function showOrder(o) {
  stopPay(); const tok = payTok;
  rememberOrder(o);
  if (o.status === 'lunas') return showPaid(o);
  if (o.status === 'menunggu') return showQr(o, tok);
  if (o.status === 'perlu_refund') {
    payView(`<h2>Pembayaran masuk, stok habis</h2><p>Maaf, stok habis saat pembayaranmu masuk. Hubungi owner dan kirim kode ini untuk pengembalian dana:</p><p class="kodebox">${esc(o.kode)}</p>${payClose}`); return bindClose();
  }
  payView(`<h2>Pesanan ${o.status === 'batal' ? 'dibatalkan' : 'kedaluwarsa'}</h2><p>Sudah terlanjur bayar? Tekan “Cek pembayaran”. Kalau belum, buat pesanan baru.</p>
    <div class="row"><button type="button" class="btn ghost" id="pclose">Tutup</button><button type="button" class="btn" id="precheck">Cek pembayaran</button></div>`);
  bindClose(); $('#precheck').onclick = () => openOrder(o.kode);
}
function qrHtml(o) {
  const q = o.qr || '';
  try {
    if (/^0002/.test(q) && window.makeQrSvg) return makeQrSvg(q, 248);
    if (o.gambar) return `<img class="qr-img" src="${esc(o.gambar)}" alt="Kode QRIS" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('p'),{className:'note',textContent:'Gambar QRIS gagal dimuat. Tekan Cek pembayaran atau buat pesanan baru.'}))">`;
    if (/^(iVBOR|\/9j\/)[A-Za-z0-9+/=]+$/.test(q)) return `<img src="data:image/${q[0] === 'i' ? 'png' : 'jpeg'};base64,${q}" alt="Kode QRIS" width="248" height="248">`;
    if (q && window.makeQrSvg) return makeQrSvg(q, 248);
  } catch (e) {}
  return '<p class="note">QR tidak bisa ditampilkan.</p>';
}
/* v212: kartu QRIS bertema situs (dipakai Aplikasi Premium dan top-up Saldo Mochi). Waktu mundur + batang sisa waktu diisi oleh tick() pemanggil. */
function qrisCard(o, judul, sub) {
  return `<div class="qpay"><div class="qpay-head"><span class="qpay-tag">QRIS</span><b class="qpay-ttl">${esc(judul)}</b></div>
    ${sub ? `<p class="qpay-sub">${sub}</p>` : ''}
    <div class="qpay-frame"><i class="qc tl"></i><i class="qc tr"></i><i class="qc bl"></i><i class="qc br"></i><div class="qr-box">${qrHtml(o)}</div></div>
    <p class="qpay-amt"><small>Total bayar</small><b>${rupiah(o.jumlah)}</b></p>
    <div class="qpay-bar" role="presentation"><span id="qbar"></span></div>
    <p class="pay-time">Berlaku <b id="cd">--:--</b></p>
    <p class="pay-status" id="ps" aria-live="polite">Menunggu pembayaran…</p></div>`;
}
const qrisBar = (sisa, total) => { const b = document.getElementById('qbar'); if (b) b.style.width = Math.max(0, Math.min(100, total > 0 ? sisa * 100 / total : 0)).toFixed(1) + '%'; };
function showQr(o, tok) {
  payView(`<h2>Bayar dengan QRIS</h2>${qrisCard(o, 'Daftar Harga · MochiLyn', `${esc(o.produk)} · ${esc(o.paket)} × ${o.qty}`)}
    ${o.fee ? `<p class="hint" style="text-align:center">Sudah termasuk fee QRIS 0,5% (${rupiah(o.fee)})</p>` : ''}${o.trx ? `<p class="hint" style="text-align:center">ID transaksi: <b>${esc(o.trx)}</b></p>` : ''}
    <p class="hint">Scan dengan e-wallet atau m-banking. Pesan muncul otomatis setelah pembayaran masuk, jadi jangan tutup halaman ini.</p>
    <div class="row"><button type="button" class="btn ghost" id="pb">Batalkan</button><button type="button" class="btn" id="pc">Cek pembayaran</button></div>`);
  const status = t => { const e = $('#ps'); if (e) e.textContent = t; };
  const deadline = Date.now() + o.sisa * 1000, total0 = o.sisa;
  const poll = async () => {
    clearTimeout(payTimer);
    if (tok !== payTok) return;
    try {
      const r = await rpc('premium_cek_order', { p_kode: o.kode });
      if (tok !== payTok) return;
      if (r.error) throw new Error();
      if (r.status !== 'menunggu') return showOrder(r);
      status('Menunggu pembayaran…');
    } catch (e) { status('Koneksi bermasalah, mencoba lagi…'); }
    if (tok === payTok) payTimer = setTimeout(poll, 4000);
  };
  const tick = async () => {
    const s = Math.max(0, Math.round((deadline - Date.now()) / 1000)), cd = $('#cd');
    if (cd) cd.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    qrisBar(s, total0);
    if (s > 0) return;
    clearInterval(payTick); clearTimeout(payTimer); payTick = 0;
    try { const r = await rpc('premium_cek_order', { p_kode: o.kode }); if (tok !== payTok) return; showOrder(r.status === 'menunggu' ? Object.assign(r, { status: 'kadaluarsa' }) : r); }
    catch (e) { if (tok === payTok) showOrder(Object.assign({}, o, { status: 'kadaluarsa' })); }
  };
  payTick = setInterval(tick, 1000); tick();
  payTimer = setTimeout(poll, 3000);
  $('#pc').onclick = () => { status('Memeriksa…'); poll(); };
  $('#pb').onclick = async () => {
    if (!(await konfirm('Batalkan pesanan ini?'))) return;
    try { const r = await rpc('premium_batal_order', { p_kode: o.kode }); showOrder(r); reloadPrem(); } catch (e) { status('Gagal membatalkan. Coba lagi.'); }
  };
}
function showPaid(o) {
  const saved = (readOrders().find(x => x.kode === o.kode) || {}).saved;
  payView(`<h2>Pembayaran berhasil ✅</h2><p class="pay-sum">${esc(o.produk)} · ${esc(o.paket)} × ${o.qty}</p>${o.trx ? `<p class="hint" style="text-align:center">ID transaksi: <b>${esc(o.trx)}</b>${o.metode === 'saldo' ? ' · dibayar dengan Saldo Mochi' : ''}</p>` : ''}
    <p class="hint">Pesanmu otomatis disimpan di perangkat ini sebagai file .txt. Kalau tidak muncul, tekan “Simpan .txt”.</p>
    <pre class="pesan">${esc(o.pesan.join('\n\n'))}</pre>
    <p class="hint" id="editorNote"></p>
    <div class="row"><button type="button" class="btn ghost" id="pcopy">Salin</button><button type="button" class="btn" id="psave">Simpan .txt</button></div>${payClose}`);
  bindClose();
  const save = () => { saveFile(fileName(o), buildTxt(o)); rememberOrder(o, true); };
  $('#psave').onclick = save;
  $('#pcopy').onclick = async () => { try { await navigator.clipboard.writeText(o.pesan.join('\n')); $('#pcopy').textContent = 'Tersalin'; } catch (e) { $('#pcopy').textContent = 'Tidak bisa menyalin'; } };
  if (!saved) save();
  if (/^(alight|capcut)/i.test(o.produk)) claimEditor(o.kode).then(t => { const e = $('#editorNote'); if (e) e.textContent = t; });
}

/* ----- pesanan saya (disimpan di perangkat pembeli) ----- */
function openMyOrders() {
  const a = readOrders();
  const d = dlg('ordDlg', `<h2>Pesanan saya</h2>${a.length ? `<ul class="ord-list">${a.map(x => `<li class="ord"><div><b>${esc(x.produk)}</b> · ${esc(x.paket)} × ${x.qty}<br><small>${rupiah(x.total)} · ${esc(fmtTime(x.waktu))} · <span class="badge ${esc(x.status)}">${esc(STATUS_TXT[x.status] || x.status)}</span></small></div>
      <div class="ord-act">${x.status === 'lunas' && x.txt ? `<button type="button" class="mini" data-act="dl" data-k="${esc(x.kode)}">Unduh .txt</button>` : ''}${x.status === 'lunas' && /^(alight|capcut)/i.test(x.produk) ? `<button type="button" class="mini" data-act="claim" data-k="${esc(x.kode)}">Klaim Editor</button>` : ''}<button type="button" class="mini" data-act="open" data-k="${esc(x.kode)}">${x.status === 'lunas' ? 'Lihat' : x.status === 'menunggu' ? 'Lanjutkan' : 'Cek'}</button></div></li>`).join('')}</ul>` : '<p class="note">Belum ada pesanan di perangkat ini.</p>'}
    <div class="row"><button type="button" class="btn ghost" id="oclose">Tutup</button></div>`);
  $('#oclose').onclick = () => d.close();
  d.onclick = e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const x = readOrders().find(y => y.kode === b.dataset.k); if (!x) return;
    if (b.dataset.act === 'dl') return saveFile(fileName(x), x.txt);
    if (b.dataset.act === 'claim') { claimEditor(x.kode).then(t => kabar(t)); return; }
    d.close(); openOrder(x.kode);
  };
}

/* ----- owner ----- */
/* Saldo akun gateway QRIS (Dongtube + NexaPayz) = PRIBADI: hanya login Owner yang bisa (fungsi database qris_saldo_gateway cek owner). */
const QRIS_ERR = { bukan_owner: 'Khusus owner (login owner lagi)', api_key_kosong: 'API key belum diisi', koneksi_gagal: 'Tidak terjangkau', api_menolak: 'Ditolak (cek API key)', respon_tidak_dikenal: 'Saldo tidak terbaca', respon_bukan_json: 'Balasan tidak dikenal' };
async function qrisSaldoTxt() {
  const r = await rpc('qris_saldo_gateway', {});
  if (r && r.error) throw new Error(QRIS_ERR[r.error] || 'Gagal: ' + r.error);
  const nama = { dongtube: 'Dongtube', nexapayz: 'NexaPayz' };
  return ['dongtube', 'nexapayz'].map(k => {
    const x = (r && r[k]) || {};
    const t = x.saldo != null ? rupiah(Math.round(x.saldo)) + (x.pending ? ` (tertahan ${rupiah(Math.round(x.pending))})` : '') : (QRIS_ERR[x.error] || x.error || '-');
    return `${nama[k]}${r.utama === k ? ' (utama)' : ''}: ${t}`;
  }).join('\n');
}
async function openCfg() {
  const d = dlg('cfgDlg', `<form id="cfgForm"><h2>Pembayaran QRIS</h2><p class="hint">API key tiap penyedia. Hanya terlihat oleh owner, tidak pernah dikirim ke pembeli. Kalau QRIS utama error, otomatis pakai yang lain (cadangan) selama API key-nya terisi.</p>
    <div class="qgw" id="cfgGw"><small>Saldo gateway (pribadi, hanya owner)</small><b id="cfgGwVal" style="white-space:pre-line">…</b><button type="button" class="mini" id="cfgGwRef">Segarkan</button></div>
    <label class="fld">QRIS utama<select id="cfgUtama"><option value="dongtube">QRIS 1 · Dongtube</option><option value="nexapayz">QRIS 2 · NexaPayz</option></select></label>
    <label class="fld">API key Dongtube (QRIS 1)<input id="cfgKey" type="password" autocomplete="off" spellcheck="false" placeholder="Memuat…" disabled></label>
    <label class="fld">API key NexaPayz (QRIS 2)<input id="cfgKey2" type="password" autocomplete="off" spellcheck="false" placeholder="Memuat…" disabled></label>
    <label class="fld">Secret webhook NexaPayz (opsional)<input id="cfgSec2" type="password" autocomplete="off" spellcheck="false" placeholder="Kosong = pakai API key" disabled></label>
    <label class="chk"><input type="checkbox" id="cfgShow"> Tampilkan</label><p class="err" id="cfgErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="cfgClose">Tutup</button><button class="btn" id="cfgSave" disabled>Simpan</button></div></form>`);
  $('#cfgClose').onclick = () => d.close();
  rpc('premium_versi', {}).then(v => { const h = d.querySelector('.hint'); if (h) h.insertAdjacentHTML('afterend', `<p class="hint">Versi SQL terpasang: ${esc(v)} (harus v9)</p>`); }).catch(() => { const h = d.querySelector('.hint'); if (h) h.insertAdjacentHTML('afterend', '<p class="err">Versi SQL lama / belum terpasang. Jalankan premium-setup.sql terbaru.</p>'); });
  $('#cfgShow').onchange = e => { const t = e.target.checked ? 'text' : 'password'; ['#cfgKey', '#cfgKey2', '#cfgSec2'].forEach(i => { $(i).type = t; }); };
  rpc('qris_versi', {}).then(v => { const h = d.querySelector('.hint'); if (h) h.insertAdjacentHTML('afterend', `<p class="hint">SQL QRIS: ${esc(v)}${v === 'qris-dua-v1' ? '' : ' (harus qris-dua-v1, jalankan qris-setup.sql)'}</p>`); }).catch(() => { const h = d.querySelector('.hint'); if (h) h.insertAdjacentHTML('afterend', '<p class="err">SQL QRIS belum terpasang. Jalankan qris-setup.sql di Supabase.</p>'); });
  const gw = async () => { const el = $('#cfgGwVal'); if (!el) return; el.textContent = '…'; try { el.textContent = await qrisSaldoTxt(); } catch (x) { el.textContent = x.message; } };
  $('#cfgGwRef').onclick = gw; gw();
  const KUNCI = { dongtube_pay_key: '#cfgKey', nexapayz_key: '#cfgKey2', nexapayz_secret: '#cfgSec2', qris_utama: '#cfgUtama' };
  try {
    const r = await api('/rest/v1/premium_pengaturan?select=kunci,nilai&kunci=in.(' + Object.keys(KUNCI).join(',') + ')');
    const m = {}; (r || []).forEach(x => { m[x.kunci] = x.nilai; });
    Object.keys(KUNCI).forEach(k => { $(KUNCI[k]).value = m[k] || (k === 'qris_utama' ? 'dongtube' : ''); });
    ['#cfgKey', '#cfgKey2', '#cfgSec2'].forEach(i => { $(i).disabled = false; }); $('#cfgKey').placeholder = $('#cfgKey2').placeholder = 'Belum diisi'; $('#cfgSave').disabled = false;
  } catch (e) { $('#cfgErr').textContent = 'Gagal memuat. Login owner lagi dan pastikan premium-setup.sql sudah dijalankan.'; }
  $('#cfgForm').onsubmit = async e => {
    e.preventDefault();
    try {
      for (const k of Object.keys(KUNCI)) {
        const nilai = $(KUNCI[k]).value.trim();
        const r = await api('/rest/v1/premium_pengaturan?kunci=eq.' + k, { method: 'PATCH', body: { nilai }, headers: { Prefer: 'return=representation' } });
        if (!r || !r.length) await api('/rest/v1/premium_pengaturan', { method: 'POST', body: { kunci: k, nilai } });
      }
      $('#cfgErr').textContent = ''; d.close();
    } catch (x) { $('#cfgErr').textContent = 'Gagal menyimpan. Coba login owner lagi.'; }
  };
}
async function openLog() {
  const d = dlg('logDlg', '<h2>Riwayat pesanan</h2><div id="logBody"><p class="note">Memuat…</p></div><div class="row"><button type="button" class="btn ghost" id="logClose">Tutup</button></div>', 'wide');
  $('#logClose').onclick = () => d.close();
  const draw = async () => {
    try {
      const a = await api('/rest/v1/premium_order?select=kode,produk_nama,paket_label,qty,total,status,trx_id,created_at,raw_buat,raw_status&order=created_at.desc&limit=40');
      $('#logBody').innerHTML = a.length ? `<ul class="ord-list">${a.map(x => `<li class="ord"><div><b>${esc(x.produk_nama)}</b> · ${esc(x.paket_label)} × ${x.qty}<br><small>${rupiah(x.total)} · ${esc(fmtTime(x.created_at))} · <span class="badge ${esc(x.status)}">${esc(STATUS_TXT[x.status] || x.status)}</span></small>
        <details><summary>Detail</summary><small>Kode: ${esc(x.kode)}<br>ID invoice: ${esc(x.trx_id || '-')}<br>Buat: ${esc(x.raw_buat || '-')}<br>Status: ${esc(x.raw_status || '-')}</small></details></div>
        <div class="ord-act">${x.status !== 'lunas' ? `<button type="button" class="mini" data-k="${esc(x.kode)}">Tandai lunas</button>` : ''}</div></li>`).join('')}</ul>` : '<p class="note">Belum ada pesanan.</p>';
    } catch (e) { $('#logBody').innerHTML = '<p class="err">Gagal memuat. Login owner lagi.</p>'; }
  };
  d.onclick = async e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    if (!(await konfirm('Tandai lunas? Pastikan uang sudah masuk di gateway QRIS. Stok akan diberikan ke pesanan ini.'))) return;
    try { const r = await rpc('premium_owner_lunaskan', { p_kode: b.dataset.k }); if (r.error) throw new Error(); await draw(); } catch (x) { kabar('Gagal menandai lunas.'); }
  };
  draw();
}
function openPkt(pr, k) {
  const d = dlg('pktDlg', `<form id="pktForm"><h2>${k ? 'Ubah paket' : 'Tambah paket'}</h2>
    <label class="fld">Nama paket<input id="pl" value="${esc(k ? k.label : '')}" placeholder="mis. 1 Tahun" required></label>
    <label class="fld">Harga<input id="ph" value="${k ? k.harga : ''}" placeholder="mis. 5k atau 5000" required></label>
    <label class="chk"><input type="checkbox" id="pa" ${!k || k.aktif ? 'checked' : ''}> Tampilkan ke pembeli</label><p class="err" id="pe" role="alert"></p>
    <div class="row">${k ? '<button type="button" class="btn ghost" id="pdel">Hapus</button>' : ''}<button type="button" class="btn ghost" id="pcan">Batal</button><button class="btn">Simpan</button></div></form>`);
  $('#pcan').onclick = () => d.close();
  if (k) $('#pdel').onclick = async () => {
    if (!(await konfirm(`Hapus paket "${k.label}" beserta semua stoknya?`))) return;
    try { await api(`/rest/v1/premium_paket?id=eq.${k.id}`, { method: 'DELETE' }); d.close(); reloadPrem(); } catch (e) { $('#pe').textContent = 'Gagal menghapus.'; }
  };
  $('#pktForm').onsubmit = async e => {
    e.preventDefault();
    const label = $('#pl').value.trim(), harga = toRupiah($('#ph').value);
    if (!label || harga === null || harga < 100 || harga > 10000000) { $('#pe').textContent = 'Isi nama dan harga dengan benar (minimal 100), contoh 5k atau 5000.'; return; }
    const body = { label, harga, aktif: $('#pa').checked };
    try {
      if (k) await api(`/rest/v1/premium_paket?id=eq.${k.id}`, { method: 'PATCH', body });
      else await api('/rest/v1/premium_paket', { method: 'POST', body: Object.assign(body, { produk_id: pr.id, urutan: pr.paket.length + 1 }) });
      d.close(); reloadPrem();
    } catch (x) { $('#pe').textContent = 'Gagal menyimpan. Coba login owner lagi.'; }
  };
}
async function openStok(pr, k) {
  const d = dlg('stokDlg', `<h2>Stok · ${esc(pr.nama)} · ${esc(k.label)}</h2><div id="stokBody"><p class="note">Memuat…</p></div>`, 'wide');
  d.onDlgClose = reloadPrem;
  const draw = async () => {
    const body = $('#stokBody');
    try {
      const rows = await api(`/rest/v1/premium_stok?select=id,pesan,order_id,terjual_at&paket_id=eq.${k.id}&order=id`);
      const free = rows.filter(r => !r.order_id), held = rows.filter(r => r.order_id && !r.terjual_at).length, sold = rows.filter(r => r.terjual_at).length;
      body.innerHTML = `<p class="stok-sum"><b>${free.length}</b> tersedia · ${held} sedang dibayar · ${sold} terjual</p>
        <form id="stokAdd"><label class="fld">Tambah stok (satu pesan per baris)<textarea id="sa" rows="4" placeholder="email: a@b.com | password: 123456"></textarea></label>
        <label class="fld">Salin setiap baris sebanyak<input id="sn" type="number" min="1" max="100" value="1"></label><p class="err" id="se" role="alert"></p><button class="btn">Tambah stok</button></form>
        <h3>Belum terjual</h3><ul class="stok-list">${free.map(r => `<li><code>${esc(r.pesan)}</code><button type="button" class="mini danger" data-id="${r.id}">Hapus</button></li>`).join('') || '<li class="note">Kosong</li>'}</ul>
        <div class="row"><button type="button" class="btn ghost" id="stokClose">Tutup</button></div>`;
      $('#stokClose').onclick = () => d.close();
      $('#stokAdd').onsubmit = async e => {
        e.preventDefault();
        const ls = $('#sa').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean), n = Math.min(100, Math.max(1, parseInt($('#sn').value, 10) || 1));
        const out = []; ls.forEach(s => { for (let i = 0; i < n; i++) out.push({ paket_id: k.id, pesan: s.slice(0, 2000) }); });
        if (!out.length) { $('#se').textContent = 'Tulis minimal satu pesan.'; return; }
        if (out.length > 300) { $('#se').textContent = 'Maksimal 300 stok sekali tambah.'; return; }
        try { await api('/rest/v1/premium_stok', { method: 'POST', body: out }); draw(); } catch (x) { $('#se').textContent = 'Gagal menambah. Coba login owner lagi.'; }
      };
      $('.stok-list').onclick = async e => {
        const b = e.target.closest('button[data-id]'); if (!b) return;
        try { await api(`/rest/v1/premium_stok?id=eq.${b.dataset.id}&order_id=is.null`, { method: 'DELETE' }); draw(); } catch (x) { kabar('Gagal menghapus.'); }
      };
    } catch (e) { body.innerHTML = '<p class="err">Gagal memuat. Login owner lagi.</p>'; }
  };
  draw();
}

init();
