/* ANIMELYN (v55): tempat nonton anime + panel Owner. Alamat: #anime (home), #anime/a/<id> (detail), #anime/e/<id> (pemutar), #anime/u (profil, anprofil.js v68), #anime/owner (panel Owner).
   SQL: anime-setup.sql. Akun komentar / like / favorit = akun chat yang sama. Video lewat link per resolusi (360/480/720/1080), server Drive dulu.
   v59: server Supabase (storage akun Supabase lain; dikelola di Panel Owner > Storage Supabase). v57: server Drive & Proton; satu resolusi boleh punya beberapa link. Menambah server baru: satu objek di AN_SERVER (cocok, info).
   v56: jadwal hari & jam tayang, Season 1/2/3 dst, Chat Global (Channel 1 & 2). SQL tambahan: anime-v2-setup.sql.
   Memakai dari app.js: $, app, esc, cfg, rpc, tokenNow, isOwner, chat, refreshMe, openChat, route, nameHtml, avaHtml, loadPps. */
'use strict';

const AN_PROXY = String(cfg.ANIME_PROXY_URL || '').replace(/\/+$/, '');
const AN_KEY = String(cfg.DRIVE_API_KEY || '').trim(); // v60: kunci API Google Drive (publishable, dibatasi ke domain website) untuk streaming Drive langsung di pemutar
const AN_RES = [360, 480, 720, 1080];

/* ---------- Server video: Drive & Proton (urutan = prioritas). Tambah server baru: satu objek di sini ---------- */
// cocok(u) = mengenali link; info(u) = { inline: bisa diputar di pemutar AnimeLynn?, src: alamat video, embed: pemutar bawaan situs, buka: halaman asli, ket: pesan, poster }
const AN_SERVER = [
  {
    nama: 'Drive',
    cocok: u => /(?:drive|docs)\.google\.com/.test(u),
    info: u => {
      const id = (u.match(/\/d\/([\w-]+)/) || u.match(/[?&]id=([\w-]+)/) || [])[1] || '';
      if (!id) return { inline: false, buka: u, ket: 'Link Drive tidak dikenali. Pakai link berbentuk .../file/d/ID/view.' };
      // urutan coba (otomatis lanjut ke berikutnya kalau gagal): proxy panel > Drive API (kunci) > unduhan langsung Drive
      const srcs = [];
      if (AN_PROXY) srcs.push(`${AN_PROXY}/stream?id=${id}`);
      if (AN_KEY) srcs.push(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true&acknowledgeAbuse=true&key=${encodeURIComponent(AN_KEY)}`);
      srcs.push(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`);
      return {
        inline: true, srcs,
        src: srcs[0],
        embed: `https://drive.google.com/file/d/${id}/preview`, buka: `https://drive.google.com/file/d/${id}/view`,
        poster: `https://drive.google.com/thumbnail?id=${id}&sz=w500`
      };
    }
  },
  {
    nama: 'Proton',
    cocok: u => /^https?:\/\/(?:[\w-]+\.)?proton\.(?:me|ch)\//i.test(u),
    info: u => /\/urls\//i.test(u)
      ? { inline: false, buka: u, ket: 'Proton Drive mengenkripsi file dan tidak punya alamat video langsung, jadi belum bisa diputar di dalam pemutar ini. Buka di Proton Drive untuk menontonnya.' }
      : { inline: false, buka: u, ket: 'Ini link pribadi Proton: hanya bisa dibuka akun pemilik yang sedang login, bukan link bagikan. Owner perlu membuat link bagikan (Proton Drive > klik kanan file > Bagikan > Buat link).' }
  },
  {
    nama: 'Supabase',
    cocok: u => /^https:\/\/[a-z0-9-]+\.supabase\.(?:co|in)\/storage\/v1\/(?:object\/(?:public|sign)|render)\//i.test(u),
    info: u => ({ inline: true, src: u, buka: u })
  },
  { nama: 'Langsung', cocok: () => true, info: u => ({ inline: true, src: u, buka: u }) }
];
function anSrc(u) {
  u = String(u || '').trim();
  const s = AN_SERVER.find(x => x.cocok(u));
  return Object.assign({ server: s.nama, inline: true, src: '', embed: '', buka: u, ket: '' }, s.info(u));
}
// satu resolusi boleh punya beberapa link (Drive dan/atau Proton), satu baris satu link
const anLinks = txt => (String(txt || '').match(/https?:\/\/[^\s,]+/g) || []).map(u => Object.assign({ url: u }, anSrc(u)));
// link pribadi Proton (/u/2/…/file/…/view) tidak bisa dibuka orang lain; hanya link bagikan (/urls/…) yang berguna
const anCekLink = txt => anLinks(txt).some(x => x.server === 'Proton' && !/\/urls\//i.test(x.url))
  ? 'Link Proton harus link bagikan (drive.proton.me/urls/…#…), bukan link pribadi /u/…/file/…/view. Buat di Proton Drive: klik kanan file > Bagikan > Buat link.' : '';
function anPoster(u) {
  u = String(u || '').trim(); if (!u) return '';
  const i = anSrc(u); return i.poster || u;
}
const anU = u => String(u).replace(/['"()\s\\]/g, c => encodeURIComponent(c));

/* ---------- Umum ---------- */
const AN_ERR = {
  belum_aktif: 'Fitur ini belum aktif. Jalankan anime-setup.sql lalu anime-v2-setup.sql di Supabase.',
  channel_tidak_valid: 'Channel tidak valid.',
  data_tidak_valid: 'Data tidak valid. Project URL harus berbentuk https://xxxx.supabase.co, key minimal 20 huruf, bucket 3 sampai 63 huruf kecil/angka.',
  terlalu_banyak: 'Maksimal 8 storage.',
  koneksi: 'Koneksi bermasalah. Coba lagi.',
  sesi_habis: 'Masuk dulu: tombol Chat di Home (akun chat) atau login Owner.',
  pesan_tidak_valid: 'Isi komentar 1 sampai 500 huruf.',
  terlalu_cepat: 'Terlalu cepat, tunggu sebentar.',
  bukan_owner: 'Khusus Owner. Login Owner dulu.',
  tidak_ada: 'Data tidak ditemukan.',
  judul_tidak_valid: 'Judul wajib diisi (maks 150 huruf).',
  tidak_valid: 'Nilai tidak valid.'
};
const anErrTxt = r => r && r.error === 'diblokir' ? `Kamu diblokir sementara. Sisa sekitar ${r.sisa} menit.` : (AN_ERR[r && r.error] || 'Gagal. Coba lagi.');
async function anCall(fn, body, withToken) {
  try { return await rpc(fn, withToken ? Object.assign({ p_token: tokenNow() }, body || {}) : (body || {})); }
  catch (e) { const t = String(e && e.message || e); return { error: /Could not find the function|PGRST202|404/.test(t) ? 'belum_aktif' : 'koneksi' }; }
}
const anArr = x => Array.isArray(x) ? x : [];
const anLogged = () => isOwner() || !!chat;
function anLogin() { if (typeof loginGo === 'function') return loginGo('Masuk atau daftar dulu.'); $('#chatDlg').addEventListener('close', () => route(), { once: true }); openChat(); }
function anToast(t) {
  const d = document.createElement('div'); d.className = 'an-toast'; d.textContent = t; document.body.appendChild(d);
  setTimeout(() => d.remove(), 2400);
}
const anNo = n => String(+n);
const AN_HARI = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const AN_HARI_S = ['', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const anHariIni = () => ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Jakarta' })] || 1;
const anEpL = (s, n) => (+s > 1 ? 'S' + s + ' ' : '') + 'Ep ' + anNo(n);
const anJadwal = a => a && a.hari ? AN_HARI[a.hari] + (a.jam ? ' ' + a.jam + ' WIB' : '') : '';
const anJamCmp = (x, y) => String(x.jam || '99:99').localeCompare(String(y.jam || '99:99'));
const anT = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function anAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'baru saja'; if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
  if (s < 86400) return Math.floor(s / 3600) + ' jam lalu'; if (s < 2592000) return Math.floor(s / 86400) + ' hari lalu';
  return new Date(iso).toLocaleDateString('id-ID');
}
const AN_IC = {
  play: 'M8 5v14l11-7z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  vol: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z',
  mute: 'M3 9v6h4l5 5V4L7 9H3zm13.6 3 2.4-2.4-1.4-1.4-2.4 2.4-2.4-2.4-1.4 1.4 2.4 2.4-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zM11 20h2v3h-2zM1 11h3v2H1zM20 11h3v2h-3zM4.2 5.6l1.4-1.4 2.1 2.1-1.4 1.4zM16.3 17.7l1.4-1.4 2.1 2.1-1.4 1.4zM4.2 18.4l2.1-2.1 1.4 1.4-2.1 2.1zM16.3 6.3l2.1-2.1 1.4 1.4-2.1 2.1z',
  chat: 'M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8l-5 4V5a1 1 0 0 1 1-1z',
  heart: 'M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z',
  star: 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z',
  full: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
  prev: 'M6 6h2v12H6zM9.5 12 18 18V6z', next: 'M16 6h2v12h-2zM6 18l8.5-6L6 6z',
  down: 'M11 3h2v9.2l3.6-3.6 1.4 1.4-6 6-6-6 1.4-1.4 3.6 3.6zM5 19h14v2H5z'
};
AN_IC.mini = 'M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z';
const anIc = (n, on) => `<svg viewBox="0 0 24 24" aria-hidden="true"${n === 'heart' || n === 'star' ? ` class="an-ico${on ? ' on' : ''}"` : ''}><path d="${AN_IC[n]}"/></svg>`;
const anSkipIc = fwd => `<svg viewBox="0 0 24 24" aria-hidden="true"><path ${fwd ? 'transform="translate(24 0) scale(-1 1)" ' : ''}d="M12 5V2L7 6.5 12 11V8a5 5 0 1 1-5 5H5a7 7 0 1 0 7-8z"/><text x="12" y="16" font-size="7" text-anchor="middle" font-weight="700" fill="currentColor">10</text></svg>`;

/* ---------- Lanjut tonton (lokal untuk tamu, server untuk akun) ---------- */
const anLtKey = () => 'anime_lt_' + (isOwner() ? 'owner' : chat ? chat.username : 'tamu');
const anLtGet = () => { try { return JSON.parse(localStorage.getItem(anLtKey()) || '[]'); } catch (e) { return []; } };
function anLtPut(rec) {
  try {
    const a = anLtGet().filter(x => x.id !== rec.id);
    if (!(rec.durasi > 0 && rec.detik >= rec.durasi * 0.95)) a.unshift(rec);
    localStorage.setItem(anLtKey(), JSON.stringify(a.slice(0, 20)));
  } catch (e) { /* abaikan */ }
}
async function anLanjut() {
  if (anLogged()) { const r = await anCall('anime_lanjut', {}, true); if (r && Array.isArray(r.list)) return r.list; }
  return anLtGet();
}

/* ---------- Kartu ---------- */
const anPosterHtml = (poster, judul, badge, st) => {
  const p = anPoster(poster);
  return `<span class="an-poster"><i>${esc(String(judul || '?').trim().slice(0, 1).toUpperCase())}</i>${p ? `<img class="an-pi" src="${anU(p.replace(/([?&]sz=)w\d+/, '$1w360'))}" alt="" loading="lazy" decoding="async">` : ''}${badge ? `<em>${esc(badge)}</em>` : ''}${st ? `<u>${st === 'tamat' ? 'Tamat' : 'On-going'}</u>` : ''}</span>`;
};
const anCard = a => `<a class="an-card" href="#anime/a/${a.id}">${anPosterHtml(a.poster, a.judul, a.ep_terakhir != null ? anEpL(a.season_terakhir, a.ep_terakhir) : '', a.status)}<b class="an-t">${esc(a.judul)}</b><span class="an-m">${esc(a.status === 'ongoing' && a.hari ? AN_HARI_S[a.hari] + (a.jam ? ' ' + a.jam : '') : ((a.genre || []).slice(0, 2).join(', ') || (a.tahun || '')))}</span></a>`;
const anLtCard = x => {
  const pct = x.durasi > 0 ? Math.min(100, Math.round(x.detik / x.durasi * 100)) : 0;
  return `<a class="an-card" href="#anime/e/${x.id}">${anPosterHtml(x.poster, x.anime_judul, anEpL(x.season, x.nomor))}<span class="an-bar"><span style="width:${pct}%"></span></span><b class="an-t">${esc(x.anime_judul)}</b><span class="an-m">Lanjut ${anT(x.detik)}</span></a>`;
};
const anGridHtml = (l, kosong) => l.length ? `<div class="an-grid">${l.map(anCard).join('')}</div>` : `<p class="note">${esc(kosong || 'Belum ada anime.')}</p>`;

/* ---------- Router ---------- */
let anPl = null;       // pemutar aktif: { v, save, keys, hide }
let anTab = 'home', anQuery = '', anGenre = '', anTok = 0, anHari = 0;
const anCh = { ch: +localStorage.getItem('anime_ch') === 2 ? 2 : 1, last: 0, reply: null };
let anChTimer = 0, anChLoop = 0;
const anChatStop = () => { anChLoop++; clearTimeout(anChTimer); document.body.classList.remove('an-chatfs'); };

/* ---------- v320: jendela mengambang (mini player) ----------
   Video yang sedang diputar tidak berhenti waktu pindah halaman: dipindah ke jendela kecil yang bisa digeser (jeda / buka episode / tutup).
   Dipicu otomatis saat keluar dari halaman pemutar (hashchange), atau lewat tombol "Jendela" di pemutar. Di browser desktop tombol itu memakai Picture-in-Picture asli. */
let anMini = null;
function anMiniStop() {
  if (!anMini) return;
  const m = anMini; anMini = null;
  try { m.p.save(); m.p.v.pause(); } catch (e) { /* abaikan */ }
  clearInterval(m.p.timer); window.removeEventListener('pagehide', m.p.hide);
  m.box.remove();
}
function anMiniOn() {
  const p = anPl;
  if (!p || !p.pl || !p.pl.isConnected || document.fullscreenElement || document.webkitFullscreenElement) return false;
  if (!(p.forceMini || (!p.v.paused && !p.v.ended))) return false;
  try { if (localStorage.getItem('anime_mini') === '0' && !p.forceMini) return false; } catch (e) { /* abaikan */ }
  anMiniStop(); anPl = null;
  document.removeEventListener('keydown', p.keys);
  const box = document.createElement('div'); box.id = 'anMini'; box.className = 'an-mini';
  box.innerHTML = '<div class="an-mini-bar"><b class="an-mini-t"></b><button type="button" data-m="pp" aria-label="Putar / jeda"></button><button type="button" data-m="ex" aria-label="Buka halaman episode">' + anIc('full') + '</button><button type="button" data-m="x" aria-label="Tutup">✕</button></div>';
  document.body.appendChild(box); box.prepend(p.pl); p.pl.classList.add('mini'); p.pl.classList.remove('cm', 'fs');
  const v = p.v, tt = box.querySelector('.an-mini-t'), pp = box.querySelector('[data-m=pp]');
  tt.textContent = p.judul || 'AnimeLynn';
  const ic = () => { pp.innerHTML = anIc(v.paused ? 'play' : 'pause'); };
  v.addEventListener('play', ic); v.addEventListener('pause', ic); ic();
  anMini = { p, box };
  let sx = 0, sy = 0, bx = 0, by = 0, drag = false, moved = 0;
  box.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    drag = true; moved = 0; sx = e.clientX; sy = e.clientY; const r = box.getBoundingClientRect(); bx = r.left; by = r.top;
    try { box.setPointerCapture(e.pointerId); } catch (er) { /* abaikan */ }
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    const r = box.getBoundingClientRect();
    box.style.left = Math.max(4, Math.min(innerWidth - r.width - 4, bx + dx)) + 'px';
    box.style.top = Math.max(4, Math.min(innerHeight - r.height - 4, by + dy)) + 'px';
    box.style.right = 'auto'; box.style.bottom = 'auto';
  });
  const end = e => { if (!drag) return; drag = false; if (moved < 8 && !e.target.closest('button')) { v.paused ? v.play().catch(() => {}) : v.pause(); } };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', () => { drag = false; });
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-m]'); if (!b) return;
    if (b.dataset.m === 'pp') { v.paused ? v.play().catch(() => {}) : v.pause(); }
    else if (b.dataset.m === 'x') anMiniStop();
    else if (b.dataset.m === 'ex') { const id = p.epId; anMiniStop(); location.hash = '#anime/e/' + id; }
  });
  if (v.paused && p.forceMini) { /* tetap dijeda; pengguna bisa menekan putar */ }
  return true;
}
// capture: berjalan sebelum router situs mengganti isi halaman, jadi elemen video masih terpasang dan sedang diputar
window.addEventListener('hashchange', () => { if (anPl && !/^#anime\/e\/\d+/.test(location.hash)) anMiniOn(); }, true);

function anStop(keepFs) {
  if (!anPl) return;
  const p = anPl; anPl = null;
  try { p.save(); p.v.pause(); } catch (e) { /* abaikan */ }
  clearInterval(p.timer); document.removeEventListener('keydown', p.keys); window.removeEventListener('pagehide', p.hide);
  try { if (!keepFs && document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* abaikan */ }
}
async function viewAnime(h) {
  anStop(); anChatStop();
  if (/^#anime\/e\/\d+/.test(h)) anMiniStop();   // v320: buka halaman pemutar -> jendela mengambang ditutup (video dimuat ulang di halaman)
  document.title = 'AnimeLynn';
  if (chat && !chat.uid && !isOwner()) { try { await refreshMe(); } catch (e) { /* abaikan */ } }
  if (location.hash !== h) return;
  if (/^#anime\/reels(\/\d+)?$/.test(h)) return typeof rlView === 'function' ? rlView(h) : (app.innerHTML = '<p class="note">Memuat…</p>');
  const m = h.match(/^#anime\/(a|e|owner|u|room)(?:\/(\d+|storage|role))?$/), num = m && /^\d+$/.test(m[2] || '');
  if (m && m[1] === 'a' && num) return anDetail(+m[2]);
  if (m && m[1] === 'e' && num) return anPlayer(+m[2]);
  if (m && m[1] === 'u') return anProfil(num ? +m[2] : null);
  if (m && m[1] === 'room') return anRoomPage();
  if (m && m[1] === 'owner') return m[2] === 'storage' ? anOwnerStorage() : m[2] === 'role' ? anOwnerRole() : anOwner(num ? +m[2] : 0);
  return anHome();
}

/* ---------- Home ---------- */
const AN_TABS = [['home', 'Home'], ['jadwal', 'Jadwal'], ['genre', 'Genre'], ['ongoing', 'On-going'], ['tamat', 'Tamat'], ['terbaru', 'Terbaru'], ['populer', 'Populer'], ['favorit', 'Favorit'], ['chat', 'Chat']];
function anHome() {
  app.innerHTML = `<div class="ani"><a class="back" href="#">Menu utama</a>
    <div class="an-head"><h1 class="an-logo">AnimeLynn</h1></div>
    <form class="an-search" id="anSf"><input id="anSi" type="search" placeholder="Cari judul anime…" maxlength="60" autocomplete="off" value="${esc(anQuery)}"><button class="btn">Cari</button></form>
    <div class="tabs an-tabs" id="anTabs" role="tablist"></div><div id="anBody"></div></div>`;
  $('#anSf').onsubmit = e => { e.preventDefault(); anQuery = $('#anSi').value.trim(); anBody(); };
  $('#anSi').oninput = () => { if (!$('#anSi').value.trim() && anQuery) { anQuery = ''; anBody(); } };
  $('#anTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; anTab = b.dataset.t; anQuery = ''; $('#anSi').value = ''; anBody(); };
  $('#anBody').onclick = e => {
    const go = e.target.closest('[data-go]'); if (go) { anTab = go.dataset.go; if (go.dataset.ch) anCh.ch = +go.dataset.ch; anBody(); window.scrollTo(0, 0); return; }
    const dy = e.target.closest('[data-d]'); if (dy) { anHari = +dy.dataset.d; anBody(); return; }
    const g = e.target.closest('[data-g]'); if (g) { anGenre = g.dataset.g; anBody(); return; }
    if (e.target.closest('[data-login]')) anLogin();
  };
  anBody();
}
function anTabsPaint() {
  const ks = typeof window.kzSub === 'function' ? window.kzSub('anime') : [];
  $('#anTabs').innerHTML = AN_TABS.map(([k, n]) => `<button type="button" class="tab" role="tab" data-t="${k}" aria-selected="${!anQuery && anTab === k}">${n}</button>`).join('')
    + ks.map(x => `<button type="button" class="tab" role="tab" data-t="k:${esc(x.slug)}" aria-selected="${!anQuery && anTab === 'k:' + x.slug}">${esc(x.ikon)} ${esc(x.nama)}</button>`).join('');
}
async function anBody() {
  const tok = ++anTok, box = $('#anBody'); if (!box) return;
  anChatStop(); anTabsPaint();
  box.innerHTML = '<p class="note">Memuat…</p>';
  const done = html => { if (tok === anTok && $('#anBody')) $('#anBody').innerHTML = html; };
  const fail = r => done(`<section class="notice"><p>${esc(anErrTxt(r))}</p></section>`);
  const own = isOwner() ? ' Tambahkan lewat Panel Owner.' : '';
  if (!anQuery && String(anTab).slice(0, 2) === 'k:') return window.kzSubBody(anTab.slice(2)).then(done, () => fail('Tab tidak bisa dimuat.'));

  if (anQuery) {
    const r = await anCall('anime_list', { p_q: anQuery, p_urut: 'abjad', p_limit: 60 });
    return Array.isArray(r) ? done(`<h2 class="an-h2">Hasil “${esc(anQuery)}”</h2>` + anGridHtml(r, 'Tidak ada anime dengan judul itu.')) : fail(r);
  }
  if (anTab === 'home') {
    const [lt, baru, pop, on, tm] = await Promise.all([anLanjut(),
      anCall('anime_list', { p_urut: 'terbaru', p_limit: 12 }), anCall('anime_list', { p_urut: 'populer', p_limit: 12 }),
      anCall('anime_list', { p_status: 'ongoing', p_urut: 'terbaru', p_limit: 200 }), anCall('anime_list', { p_status: 'tamat', p_urut: 'terbaru', p_limit: 12 })]);
    if (!Array.isArray(baru)) return fail(baru);
    if (!baru.length) return done(`<section class="notice"><h2>Belum ada anime</h2><p>Katalog masih kosong.${own}</p></section>`);
    const hero = anArr(pop)[0] || baru[0], hp = anPoster(hero.poster);
    const hi = anArr(on).filter(a => a.hari === anHariIni()).sort(anJamCmp);
    const sec = (judul, l, go) => l.length ? `<section class="an-sec"><div class="an-sec-h"><h2>${judul}</h2><button type="button" class="mini" data-go="${go}">Semua</button></div><div class="an-row">${l.map(anCard).join('')}</div></section>` : '';
    return done(`<a class="an-hero" href="#anime/a/${hero.id}">${hp ? `<img class="an-pi" src="${anU(hp)}" alt="" decoding="async" fetchpriority="high">` : ''}<span class="an-hero-t"><small>${hero.ep_terakhir != null ? 'Ep ' + anNo(hero.ep_terakhir) + ' · ' : ''}${hero.status === 'tamat' ? 'Tamat' : 'On-going'}</small><strong>${esc(hero.judul)}</strong><span>${esc((hero.genre || []).slice(0, 3).join(' · '))}</span></span></a>`
      + `<section class="an-chatban"><span><b>Chat Global AnimeLynn</b><small>Ngobrol bareng sesama penonton</small></span><span class="row"><button type="button" class="mini" data-go="chat" data-ch="1">Channel 1</button><button type="button" class="mini" data-go="chat" data-ch="2">Channel 2</button></span></section>`
      + (anArr(lt).length ? `<section class="an-sec"><div class="an-sec-h"><h2>Lanjut tonton</h2></div><div class="an-row">${anArr(lt).map(anLtCard).join('')}</div></section>` : '')
      + sec('Tayang hari ini', hi, 'jadwal') + sec('Terbaru', baru, 'terbaru') + sec('Populer', anArr(pop), 'populer') + sec('On-going', anArr(on).slice(0, 12), 'ongoing') + sec('Tamat', anArr(tm), 'tamat'));
  }
  if (anTab === 'jadwal') {
    const l = await anCall('anime_list', { p_status: 'ongoing', p_urut: 'abjad', p_limit: 200 }); if (!Array.isArray(l)) return fail(l);
    const today = anHariIni(); if (!anHari) anHari = today;
    const by = d => l.filter(a => a.hari === d).sort(anJamCmp), none = l.filter(a => !a.hari);
    const row = a => `<a class="an-epr" href="#anime/a/${a.id}">${anPosterHtml(a.poster, a.judul)}<span><b>${esc(a.judul)}</b><small>${a.jam ? 'Pukul ' + esc(a.jam) + ' WIB' : 'Jam belum diisi'}${a.ep_terakhir != null ? ' · terbaru ' + anEpL(a.season_terakhir, a.ep_terakhir) : ''}</small></span></a>`;
    const chips = `<div class="an-chips an-days">${[1, 2, 3, 4, 5, 6, 7].map(d => `<button type="button" class="an-chip" data-d="${d}" aria-pressed="${anHari === d}">${AN_HARI_S[d]}${d === today ? ' •' : ''} <small>${by(d).length}</small></button>`).join('')}</div>`;
    const cur = by(anHari);
    return done(`<h2 class="an-h2">Jadwal tayang · ${AN_HARI[anHari]}${anHari === today ? ' (hari ini)' : ''}</h2>${chips}`
      + (cur.length ? `<div class="an-eplist">${cur.map(row).join('')}</div>` : `<p class="note">Belum ada anime yang tayang hari ${AN_HARI[anHari]}.${isOwner() ? ' Atur di Panel Owner.' : ''}</p>`)
      + (none.length ? `<details class="an-none"><summary>On-going tanpa jadwal (${none.length})</summary><div class="an-eplist">${none.map(row).join('')}</div></details>` : '')
      + '<p class="hint">Jam memakai waktu WIB.</p>');
  }
  if (anTab === 'chat') return anChatView();
  if (anTab === 'genre') {
    const gl = await anCall('anime_genre'); if (!Array.isArray(gl)) return fail(gl);
    if (!gl.length) return done('<p class="note">Belum ada genre.</p>');
    if (anGenre && !gl.some(x => x.genre === anGenre)) anGenre = '';
    const chips = `<div class="an-chips">${gl.map(x => `<button type="button" class="an-chip" data-g="${esc(x.genre)}" aria-pressed="${anGenre === x.genre}">${esc(x.genre)} <small>${x.jml}</small></button>`).join('')}</div>`;
    if (!anGenre) return done(chips + '<p class="note">Pilih genre di atas.</p>');
    const r = await anCall('anime_list', { p_genre: anGenre, p_urut: 'terbaru', p_limit: 100 });
    return Array.isArray(r) ? done(chips + anGridHtml(r)) : fail(r);
  }
  if (anTab === 'favorit') {
    if (!anLogged()) return done('<section class="notice"><h2>Favorit</h2><p>Masuk akun chat dulu supaya favoritmu tersimpan.</p><button type="button" class="btn" data-login="1">Masuk</button></section>');
    const r = await anCall('anime_fav_list', {}, true); if (r.error) return fail(r);
    const eps = anArr(r.ep);
    return done(`<h2 class="an-h2">Anime favorit</h2>${anGridHtml(anArr(r.anime), 'Belum ada. Tekan Favorit di halaman anime.')}`
      + `<h2 class="an-h2">Episode favorit</h2>` + (eps.length ? `<div class="an-eplist">${eps.map(e => `<a class="an-epr" href="#anime/e/${e.id}">${anPosterHtml(e.poster, e.anime_judul)}<span><b>${esc(e.anime_judul)}</b><small>${anEpL(e.season, e.nomor)}${e.judul ? ' · ' + esc(e.judul) : ''}</small></span></a>`).join('')}</div>` : '<p class="note">Belum ada. Tekan bintang di pemutar.</p>'));
  }
  const q = { ongoing: { p_status: 'ongoing', p_urut: 'terbaru' }, tamat: { p_status: 'tamat', p_urut: 'terbaru' }, terbaru: { p_urut: 'terbaru' }, populer: { p_urut: 'populer' } }[anTab] || { p_urut: 'terbaru' };
  const r = await anCall('anime_list', Object.assign({ p_limit: 100 }, q));
  return Array.isArray(r) ? done(anGridHtml(r)) : fail(r);
}

/* ---------- Komentar (per anime) ---------- */
async function anKomen(box, aid, getEp) {
  box.innerHTML = `<form class="an-kf" autocomplete="off"><input maxlength="500" placeholder="${anLogged() ? 'Tulis komentar…' : 'Masuk dulu untuk komentar'}" aria-label="Komentar"><button class="btn">Kirim</button></form><p class="err" role="alert"></p><div class="an-kl"><p class="note">Memuat komentar…</p></div>`;
  const f = box.querySelector('form'), inp = f.querySelector('input'), err = box.querySelector('.err'), list = box.querySelector('.an-kl');
  const mine = c => isOwner() || (chat && c.uid > 0 && c.uid === chat.uid);
  const load = async () => {
    const ep0 = getEp ? getEp() : null;
    const r = await anCall('anime_komen_baca', { p_id: aid, p_ep: ep0 ? ep0.n : null, p_season: ep0 ? ep0.s : null });
    if (!Array.isArray(r)) { list.innerHTML = `<p class="note">${esc(anErrTxt(r))}</p>`; return; }
    list.innerHTML = r.length ? r.map(c => `<div class="an-k"><div class="an-k-a">${avaHtml(c.uid, c.username)}</div><div class="an-k-b"><div class="an-k-h"><a class="an-ul-n" href="#anime/u/${c.uid}">${nameHtml(c.username, c.role)}</a>${anLvlTag(c)}<time>${anAgo(c.created_at)}</time>${mine(c) ? `<button type="button" class="an-kx" data-id="${c.id}">Hapus</button>` : ''}</div><p>${esc(c.isi)}</p></div></div>`).join('') : '<p class="note">Belum ada komentar. Jadilah yang pertama.</p>';
    loadPps(r.map(c => ({ uid: c.uid, pv: c.pv })));
  };
  inp.onfocus = () => { if (!anLogged()) { inp.blur(); anLogin(); } };
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = '';
    if (!anLogged()) return anLogin();
    const t = inp.value.trim(); if (!t) return;
    const ep = getEp ? getEp() : null;
    const r = await anCall('anime_komen_kirim', { p_id: aid, p_isi: t, p_ep: ep ? ep.n : null, p_season: ep ? ep.s : null }, true);
    if (r.error) { err.textContent = anErrTxt(r); return; }
    inp.value = ''; load();
  };
  list.onclick = async e => {
    const b = e.target.closest('.an-kx'); if (!b || !(await konfirm('Hapus komentar ini?'))) return;
    const r = await anCall('anime_komen_hapus', { p_komen: +b.dataset.id }, true);
    if (r.error) err.textContent = anErrTxt(r); else load();
  };
  load();
}

/* ---------- Season: chip + daftar episode (dipakai halaman anime & pemutar) ---------- */
function anSeasonUI(chipsBox, listBox, eps, sel, curId, ltIds) {
  const seasons = [...new Set(eps.map(e => e.season || 1))].sort((a, b) => a - b);
  if (!seasons.includes(sel)) sel = seasons[0];
  const paint = () => {
    chipsBox.innerHTML = seasons.length > 1 ? `<div class="an-chips sm an-ss">${seasons.map(x => `<button type="button" class="an-chip" data-s="${x}" aria-pressed="${x === sel}">Season ${x}</button>`).join('')}</div>` : '';
    const l = eps.filter(e => (e.season || 1) === sel);
    listBox.innerHTML = l.length ? `<div class="an-eps">${l.map(e => `<a class="an-epb${e.id === curId ? ' cur' : ltIds && ltIds.has(e.id) ? ' on' : ''}" href="#anime/e/${e.id}" title="${esc(e.judul || '')}">${anNo(e.nomor)}<small>${anArr(e.res).length ? Math.max(...e.res) + 'p' : '—'}</small></a>`).join('')}</div>` : '<p class="note">Belum ada episode.</p>';
  };
  chipsBox.onclick = e => { const b = e.target.closest('[data-s]'); if (b) { sel = +b.dataset.s; paint(); } };
  paint();
}

/* ---------- Download (v83): per episode lewat Drive + Batch / Full Eps ---------- */
const AN_MERK = 'MochiLyn';
const anSafe = (s, max) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 120).trim();
// Nama file: [MochiLyn]-{Nama Anime}-{Eps}-({Resolusi}).mp4. {Eps} = "Ep 5" (season 2 dst: "S2 Ep 5"). Mau ubah format? Cukup baris ini.
const anFileName = (A, E, q) => `[${AN_MERK}]-${anSafe(A.judul, 100)}-${anEpL(E.season, E.nomor)}-(${q}p).mp4`;
const anDlLink = (E, q) => anLinks(E['l' + q]).find(x => x.server === 'Drive' && x.inline);   // download hanya dari link Drive
const anMB = b => b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : (b / 1048576).toFixed(1) + ' MB';
const anDlWarn = e => { e.preventDefault(); e.returnValue = ''; };
let anDlCtl = null;   // unduhan yang sedang berjalan (satu saja)

/* Ambil file dari Drive (API berkunci, boleh CORS) lalu simpan dengan nama khusus.
   Chrome/Edge desktop: ditulis langsung ke disk lewat pilih lokasi simpan (tanpa memenuhi RAM). Browser lain: dikumpulkan lalu disimpan sekaligus.
   Hasil: {ok, langsung} | {batal} | {gagal, besar} */
async function anDlRun(L, nama, onP) {
  const ctl = anDlCtl = new AbortController();
  let fh = null;
  if (window.showSaveFilePicker) {
    try { fh = await window.showSaveFilePicker({ suggestedName: nama, types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }] }); }
    catch (e) { if (e && e.name === 'AbortError') { anDlCtl = null; return { batal: true }; } fh = null; }
  }
  let res = null;
  for (const src of (L.srcs || []).filter(s => !/drive\.usercontent\.google\.com/.test(s))) {   // alamat unduhan langsung Drive tidak boleh di-fetch (tanpa CORS)
    try {
      const r = await fetch(src, { signal: ctl.signal });
      if (r.ok && r.body && !/json|html/i.test(r.headers.get('content-type') || '')) { res = r; break; }
    } catch (e) { if (ctl.signal.aborted) { anDlCtl = null; return { batal: true }; } }
  }
  const total = res ? (+res.headers.get('content-length') || 0) : 0;
  if (!res || (!fh && total > 1.5e9)) {   // tanpa penyimpanan langsung ke disk, file >1,5 GB berisiko memenuhi memori HP
    try { if (res) await res.body.cancel(); } catch (e) { /* abaikan */ }
    anDlCtl = null; return { gagal: true, besar: !!res };
  }
  let w = null; const parts = []; let got = 0;
  try {
    const rd = res.body.getReader();
    if (fh) w = await fh.createWritable();
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      got += value.length; if (w) await w.write(value); else parts.push(value);
      onP(got, total);
    }
    if (total && got < total) throw new Error('terpotong');
    if (w) await w.close();
    else {
      const u = URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }));
      const a = document.createElement('a'); a.href = u; a.download = nama; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 120000);
    }
    return { ok: true, langsung: !!fh };
  } catch (e) {
    try { if (w) await w.abort(); } catch (x) { /* abaikan */ }
    return ctl.signal.aborted ? { batal: true } : { gagal: true };
  } finally { anDlCtl = null; }
}

/* v319 (aplikasi MochiLyn): unduh langsung oleh aplikasi (streaming ke Download/MochiLynFile/AnimeLynn, notifikasi persentase, tanpa memenuhi memori).
   window.mochiDl disediakan aplikasi; di browser biasa tidak ada, jadi jalur lama (anDlRun) yang dipakai. */
async function anDlNative(L, nama, onP) {
  anDlCtl = { abort() { try { window.mochiDl.batal(); } catch (e) { /* abaikan */ } } };
  try { return await window.mochiDl.unduh({ srcs: L.srcs || [], nama, sub: 'AnimeLynn', onP }); }
  finally { anDlCtl = null; }
}

// Panel download di bawah pemutar: satu baris per resolusi yang punya link Drive
function anDlPanel(box, A, E) {
  const rows = AN_RES.map(q => ({ q, L: anDlLink(E, q) })).filter(x => x.L);
  if (!rows.length) { box.innerHTML = '<div class="an-dlb"><p class="hint">Download belum tersedia untuk episode ini (belum ada link Google Drive).</p></div>'; return; }
  box.innerHTML = `<div class="an-dlb"><b>Download episode (Google Drive)</b>${rows.map(x => `<div class="an-dlr" data-q="${x.q}">
      <div class="an-dlr-h"><span class="an-chip">${x.q}p</span><button type="button" class="mini" data-do="go">Download</button><button type="button" class="mini danger" data-do="stop" hidden>Batal</button></div>
      <small class="an-dlr-n">${esc(anFileName(A, E, x.q))}</small>
      <div class="an-dlr-p" hidden><div class="an-dlr-bar"><i></i></div><small></small></div>
      <p class="hint an-dlr-m" hidden></p></div>`).join('')}
    <p class="hint">Video diambil dari Google Drive. Chrome/Edge di komputer akan menanyakan lokasi simpan. Di HP, file disimpan ke folder Download browser setelah selesai; jangan tutup halaman ini selama proses.</p></div>`;
  box.onclick = async e => {
    const b = e.target.closest('[data-do]'); if (!b) return;
    if (b.dataset.do === 'stop') { if (anDlCtl) anDlCtl.abort(); return; }
    if (anDlCtl) return anToast('Masih ada download yang berjalan');
    const row = b.closest('.an-dlr'), q = +row.dataset.q, L = anDlLink(E, q); if (!L) return;
    const $r = s => row.querySelector(s), nama = anFileName(A, E, q);
    const bar = $r('.an-dlr-bar i'), txt = $r('.an-dlr-p small'), pw = $r('.an-dlr-p'), msg = $r('.an-dlr-m'), stop = $r('[data-do=stop]');
    const all = box.querySelectorAll('[data-do=go]');
    all.forEach(x => { x.disabled = true; }); b.hidden = true; stop.hidden = false; pw.hidden = false; msg.hidden = true;
    bar.style.width = '0%'; bar.classList.remove('ind'); txt.textContent = 'Menghubungi Drive…';
    window.addEventListener('beforeunload', anDlWarn);
    let t0 = 0;
    const r = await (window.mochiDl && window.mochiDl.unduh ? anDlNative : anDlRun)(L, nama, (g, tot) => {
      const n = Date.now(); if (n - t0 < 250) return; t0 = n;
      if (tot) bar.style.width = (g / tot * 100).toFixed(1) + '%'; else bar.classList.add('ind');
      txt.textContent = anMB(g) + (tot ? ' / ' + anMB(tot) + ' · ' + Math.floor(g / tot * 100) + '%' : '');
    });
    window.removeEventListener('beforeunload', anDlWarn);
    all.forEach(x => { x.disabled = false; }); b.hidden = false; stop.hidden = true; pw.hidden = true; msg.hidden = false;
    const direct = `https://drive.usercontent.google.com/download?id=${(L.buka.match(/\/d\/([\w-]+)/) || [])[1] || ''}&export=download&confirm=t`;
    if (r.ok && r.lokasi) { msg.textContent = `Selesai. Tersimpan di ${r.lokasi}. Tonton lewat Profil › Unduhan.`; anToast('Download selesai'); }
    else if (r.ok) { msg.textContent = r.langsung ? `Selesai. Tersimpan sebagai ${nama}` : `Selesai. Cek folder Download / notifikasi browser: ${nama}`; anToast('Download selesai'); }
    else if (r.batal) msg.textContent = 'Download dibatalkan.';
    else if (r.nativ) msg.textContent = 'Download gagal' + (r.msg ? ': ' + r.msg : '') + '. Coba lagi nanti.';
    else msg.innerHTML = `${r.besar ? 'File besar dan browser ini tidak bisa menyimpannya langsung ke disk.' : 'Drive menolak unduhan lewat website (kemungkinan kena batas unduhan atau file belum dibagikan “Siapa saja yang memiliki link”).'} Kamu masih bisa unduh langsung dari Drive, tetapi nama file mengikuti nama aslinya di Drive: <a class="mini" href="${esc(direct)}" target="_blank" rel="noopener">Unduh langsung (nama asli)</a>`;
  };
}

// Link Batch / Full Eps (isi Owner): satu baris satu link, boleh "Nama | link"; hanya Google Drive
const anBatch = t => String(t || '').split(/\r?\n/).map(l => l.trim().match(/^(?:([^|]{1,40}?)\s*\|\s*)?(https:\/\/(?:drive|docs)\.google\.com\/\S+)$/i)).filter(Boolean).map(m => ({ label: (m[1] || '').trim(), url: m[2] }));

/* ---------- Detail anime ---------- */
async function anDetail(id) {
  app.innerHTML = '<p class="note">Memuat…</p>';
  const r = await anCall('anime_detail', { p_id: id }, true);
  if (location.hash !== '#anime/a/' + id) return;
  if (r.error) { app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a><section class="notice"><p>${esc(anErrTxt(r))}</p></section></div>`; return; }
  const a = r.anime, eps = anArr(r.episode);
  document.title = a.judul + ' – AnimeLynn';
  const lt = anArr(await anLanjut()), mineLt = lt.find(x => x.anime_id === a.id);
  const ltIds = new Set(lt.filter(x => x.anime_id === a.id).map(x => x.id));
  const first = eps[0], seasons = [...new Set(eps.map(e => e.season || 1))];
  const curEp = mineLt && eps.find(e => e.id === mineLt.id);
  let fav = !!r.fav;
  const bt = anBatch(a.batch);
  app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a>
    <section class="an-det"><div class="an-det-p">${anPosterHtml(a.poster, a.judul, '', a.status)}</div>
      <div class="an-det-i"><h1>${esc(a.judul)}</h1>
        <div class="an-chips sm">${a.tahun ? `<span class="an-chip">${a.tahun}</span>` : ''}<span class="an-chip">${a.status === 'tamat' ? 'Tamat' : 'On-going'}</span><span class="an-chip">${seasons.length > 1 ? seasons.length + ' season · ' : ''}${eps.length} episode</span><span class="an-chip">${(+a.views).toLocaleString('id-ID')} tayang</span></div>
        ${a.status === 'ongoing' && a.hari ? `<div class="an-chips sm"><span class="an-chip jd">Tayang ${esc(anJadwal(a))}</span></div>` : ''}
        <div class="an-chips sm">${(a.genre || []).map(g => `<span class="an-chip g">${esc(g)}</span>`).join('')}</div>
        <div class="row an-act">${mineLt ? `<a class="btn" href="#anime/e/${mineLt.id}">Lanjut Ep ${anNo(mineLt.nomor)}</a>` : first ? `<a class="btn" href="#anime/e/${first.id}">Mulai nonton</a>` : ''}<button type="button" class="btn ghost" id="anFav">${fav ? '★ Favorit' : '☆ Favorit'}</button>${isOwner() ? `<a class="mini" href="#anime/owner/${a.id}">Kelola</a>` : ''}</div>
        ${bt.length ? `<div class="an-bt"><div class="an-bt-h">Download Batch / Full Eps</div><div class="row an-act">${bt.map((x, i) => `<a class="btn ghost" href="${esc(x.url)}" target="_blank" rel="noopener">${anIc('down')}${esc(x.label || (bt.length > 1 ? 'Batch / Full ' + (i + 1) : 'Batch / Full Eps'))}</a>`).join('')}</div></div>` : ''}
      </div></section>
    ${a.sinopsis ? `<p class="an-sin" id="anSin">${esc(a.sinopsis)}</p><button type="button" class="mini" id="anSinB">Selengkapnya</button>` : ''}
    <h2 class="an-h2">Episode</h2>
    <div id="anSn"></div><div id="anEpsBox"></div>
    <h2 class="an-h2">Komentar</h2><div id="anKm" class="an-km"></div></div>`;
  const sin = $('#anSin'); if (sin) { sin.classList.add('clamp'); $('#anSinB').onclick = () => { const c = sin.classList.toggle('clamp'); $('#anSinB').textContent = c ? 'Selengkapnya' : 'Ringkas'; }; }
  $('#anFav').onclick = async () => {
    if (!anLogged()) return anLogin();
    const x = await anCall('anime_fav_anime', { p_id: a.id }, true);
    if (x.error) return anToast(anErrTxt(x));
    fav = x.fav; $('#anFav').textContent = fav ? '★ Favorit' : '☆ Favorit'; anToast(fav ? 'Masuk favorit' : 'Dihapus dari favorit');
  };
  anSeasonUI($('#anSn'), $('#anEpsBox'), eps, curEp ? curEp.season : 1, 0, ltIds);
  anKomen($('#anKm'), a.id, null);
}

/* ---------- Pemutar ---------- */
let anPlayNext = false;   // v85: episode baru dibuka lewat tombol sebelumnya/berikutnya/auto lanjut -> langsung diputar
// v85: pasang halaman pemutar. Kalau pemutar lama sedang layar penuh (keep), elemennya DIPERTAHANKAN dan isinya diganti,
// supaya layar penuh tidak lepas saat pindah episode. Elemen di luar pemutar diganti seperti biasa.
function anMount(html, keep) {
  if (!keep || !keep.isConnected) { app.innerHTML = html; return; }
  const tmp = document.createElement('div'); tmp.innerHTML = html;
  const nAni = tmp.firstElementChild, nPl = nAni.querySelector('#anPl'), oAni = keep.parentElement;
  [...oAni.children].forEach(c => { if (c !== keep) c.remove(); });
  const kids = [...nAni.children], i = kids.indexOf(nPl);
  keep.className = nPl.className; keep.innerHTML = nPl.innerHTML;
  keep.before(...kids.slice(0, i)); keep.after(...kids.slice(i + 1));
}
async function anPlayer(epId, keepPl) {
  const wasCm = !!keepPl && keepPl.classList.contains('cm');
  let autoStart = anPlayNext || !!keepPl; anPlayNext = false;
  if (keepPl) { anStop(true); const sp0 = document.getElementById('anSp'); if (sp0) sp0.hidden = false; }
  else app.innerHTML = '<p class="note">Memuat…</p>';
  const r = await anCall('anime_ep_buka', { p_ep: epId }, true);
  if (location.hash !== '#anime/e/' + epId) return;
  const errPage = t => { app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a><section class="notice"><p>${esc(t)}</p></section></div>`; };
  if (r.error) return errPage(anErrTxt(r));
  const E = r.ep, A = r.anime;
  const lk = q => anLinks(E['l' + q]);
  const avail = AN_RES.filter(q => lk(q).length);
  document.title = `${A.judul} Ep ${anNo(E.nomor)} – AnimeLynn`;
  if (!avail.length) return errPage('Episode ini belum punya link video.');
  const dl = (navigator.connection || {}).downlink;   // Mbps perkiraan; dipakai hanya kalau belum pernah memilih resolusi
  const pref = +localStorage.getItem('anime_res') || (dl && dl < 1.5 ? 360 : dl && dl < 4 ? 480 : 720);
  let res = avail.includes(pref) ? pref : (avail.filter(q => q <= pref).pop() || avail[0]);
  const srvList = q => AN_SERVER.map(x => x.nama).filter(n => lk(q).some(x => x.server === n));
  let srv = '';
  const pickSrv = q => { const l = srvList(q), p = localStorage.getItem('anime_srv'), inl = n => (lk(q).find(x => x.server === n) || {}).inline; return l.includes(srv) ? srv : (l.includes(p) ? p : (l.find(inl) || l[0])); };
  srv = pickSrv(res);
  const curLink = () => lk(res).find(x => x.server === srv) || lk(res)[0];
  let autoNext = (() => { try { return localStorage.getItem('anime_auto') !== '0'; } catch (e) { return true; } })();
  let liked = !!r.liked, likes = +r.likes || 0, fav = !!r.fav, bright = +localStorage.getItem('anime_br') || 1;
  const epName = `${+r.jml_season > 1 ? 'Season ' + E.season + ' · ' : ''}Ep ${anNo(E.nomor)}${E.judul ? ' · ' + E.judul : ''}`;

  const tpl = `<div class="ani"><a class="back" href="#anime/a/${A.id}">${esc(A.judul)}</a>
    <div class="an-pl" id="anPl"><video id="anV" playsinline preload="auto" controlsList="nodownload"></video><div class="an-dim" id="anDim" hidden></div>
      <div class="an-tap" id="anTap"></div><span class="an-flash l" id="anFl">−10</span><span class="an-flash r" id="anFr">+10</span><div class="an-spin" id="anSp" hidden></div><div class="an-hold" id="anHold" hidden>×2 ${anIc('next')}</div>
      <div class="an-ui show" id="anUi">
        <div class="an-top"><span>${esc(A.judul)} · ${esc(epName)}</span></div>
        <div class="an-mid"><button type="button" class="sm" id="anPrev" aria-label="Episode sebelumnya"${r.prev ? '' : ' disabled'}>${anIc('prev')}</button><button type="button" id="anB10" aria-label="Mundur 10 detik">${anSkipIc(false)}</button><button type="button" class="big" id="anPp" aria-label="Putar">${anIc('play')}</button><button type="button" id="anF10" aria-label="Maju 10 detik">${anSkipIc(true)}</button><button type="button" class="sm" id="anNext" aria-label="Episode berikutnya"${r.next ? '' : ' disabled'}>${anIc('next')}</button></div>
        <div class="an-bot"><div class="an-seek"><span id="anCur">0:00</span><input type="range" id="anSk" min="0" max="1000" value="0" aria-label="Posisi"><span id="anDur">0:00</span></div>
          <div class="an-btns"><button type="button" id="anBR">${res}p</button><button type="button" id="anBS" hidden></button><button type="button" id="anBV" aria-label="Suara">${anIc('vol')}</button><button type="button" id="anBL" aria-label="Kecerahan">${anIc('sun')}</button><button type="button" class="an-auto" id="anBA"></button><span class="sp"></span><button type="button" id="anBLk" aria-label="Suka">${anIc('heart', liked)}<span id="anLkN">${likes}</span></button><button type="button" id="anBF" aria-label="Favorit episode">${anIc('star', fav)}</button><button type="button" id="anBK" aria-label="Komentar">${anIc('chat')}</button><button type="button" id="anBX" aria-label="Kecepatan putar">×1</button><button type="button" id="anBMini" aria-label="Jendela mengambang" title="Jendela mengambang">${anIc('mini')}</button><button type="button" id="anBFs" aria-label="Layar penuh">${anIc('full')}</button></div>
          <div class="an-pop" id="anPop" hidden></div></div></div>
      <div class="an-err" id="anEr" hidden></div>
      <div class="an-sheet" id="anSh" hidden><div class="an-sh-h"><b>Komentar · ${esc(A.judul)}</b><button type="button" id="anShX" aria-label="Tutup">✕</button></div><div id="anShB"></div></div>
    </div>
    <div class="an-pinfo"><h1>${esc(A.judul)}</h1><p>${esc(epName)}</p>
      <div class="row an-act">${r.prev ? `<a class="mini" href="#anime/e/${r.prev}">‹ Sebelumnya</a>` : ''}${r.next ? `<a class="mini" href="#anime/e/${r.next}">Berikutnya ›</a>` : ''}<button type="button" class="mini an-dl" id="anDl">${anIc('down')}Download</button></div>
      <div id="anDlBox" hidden></div></div>
    <h2 class="an-h2">Episode lain</h2><div id="anSn"></div><div id="anEps"></div>
    <h2 class="an-h2">Komentar</h2><div id="anKm" class="an-km"></div></div>`;
  anMount(tpl, keepPl);

  $('#anDl').onclick = () => {   // v83: panel download episode (dibuat sekali, lalu buka/tutup)
    const b = $('#anDlBox');
    if (b.hidden) { if (!b.dataset.ok) { b.dataset.ok = '1'; anDlPanel(b, A, E); } b.hidden = false; } else b.hidden = true;   // v243: tidak lagi memaksa layar menggulir ke bawah saat panel Download dibuka
  };
  const pl = $('#anPl'), v = $('#anV'), ui = $('#anUi'), pop = $('#anPop');
  let dur = 0, seekDrag = false, hideTm = 0, pendingT = +r.detik > 10 ? +r.detik : 0, wasPlaying = false, popKind = '', lastOk = true, sIdx = 0, autoEmb = false;
  if (!pendingT) { const lt0 = anLtGet().find(x => x.id === E.id); if (lt0 && lt0.detik > 10) pendingT = lt0.detik; }
  const guest = () => { if (anLogged()) return false; anToast('Masuk dulu (tombol Chat di Home)'); anLogin(); return true; };
  // kecerahan lewat lapisan gelap/terang di atas video (murah), BUKAN filter CSS: filter pada <video> membuat HP kelas menengah tersendat
  const dim = x => { const d = $('#anDim'); d.hidden = x === 1; d.style.background = x < 1 ? '#000' : '#fff'; d.style.opacity = String(x < 1 ? 1 - x : Math.min(0.5, (x - 1) * 0.8)); };
  dim(bright);

  const showUi = () => { ui.classList.add('show'); clearTimeout(hideTm); if (!v.paused && !popKind) hideTm = setTimeout(() => { ui.classList.remove('show'); }, 3000); };
  const hideUi = () => { clearTimeout(hideTm); ui.classList.remove('show'); closePop(); };
  function closePop() { popKind = ''; pop.hidden = true; }
  const setPp = () => { $('#anPp').innerHTML = anIc(v.paused ? 'play' : 'pause'); $('#anPp').setAttribute('aria-label', v.paused ? 'Putar' : 'Jeda'); };
  const setVol = () => { $('#anBV').innerHTML = anIc(v.muted || v.volume === 0 ? 'mute' : 'vol'); };

  const altBtns = () => srvList(res).filter(n => n !== srv).map(n => `<button type="button" class="mini" data-srv="${esc(n)}">Pakai ${esc(n)}</button>`).join('');
  function paintSrv() { const l = srvList(res), b = $('#anBS'); b.hidden = l.length < 2; b.textContent = srv; }
  function showExternal(L) {
    try { v.pause(); } catch (e) { /* abaikan */ }
    v.removeAttribute('src'); v.load(); lastOk = false; $('#anSp').hidden = true;
    const er = $('#anEr');
    er.innerHTML = `<p><b>Server ${esc(L.server)}</b></p><p class="hint">${esc(L.ket || 'Server ini tidak bisa diputar di dalam pemutar AnimeLynn.')}</p><div class="row"><a class="mini" href="${esc(L.buka)}" target="_blank" rel="noopener">Buka di ${esc(L.server)}</a>${altBtns()}</div>`;
    er.hidden = false; ui.classList.add('show');
  }
  function setSource(keep) {
    const L = curLink(); lastOk = true; sIdx = 0; if (keep) autoEmb = false; paintSrv();
    $('#anBR').textContent = res + 'p'; $('#anEr').hidden = true;
    if (keep && v.currentTime > 1) pendingT = v.currentTime;
    if (!L.inline) return showExternal(L);
    $('#anSp').hidden = false;
    wasPlaying = keep ? !v.paused : autoStart; autoStart = false;
    v.src = (L.srcs && L.srcs[0]) || L.src; v.load();
  }
  v.addEventListener('loadedmetadata', () => {
    dur = v.duration || 0; $('#anDur').textContent = anT(dur);
    if (pendingT > 0 && dur && pendingT < dur - 8) { try { v.currentTime = Math.max(0, pendingT - 2); } catch (e) { /* abaikan */ } }
    pendingT = 0; $('#anSp').hidden = true;
    if (wasPlaying) v.play().catch(() => {});
  });
  v.addEventListener('timeupdate', () => { if (!seekDrag && dur) $('#anSk').value = Math.round(v.currentTime / dur * 1000); $('#anCur').textContent = anT(v.currentTime); });
  v.addEventListener('play', () => { setPp(); showUi(); });
  v.addEventListener('pause', () => { setPp(); ui.classList.add('show'); clearTimeout(hideTm); save(); });
  v.addEventListener('waiting', () => { $('#anSp').hidden = false; });
  v.addEventListener('playing', () => { $('#anSp').hidden = true; });
  v.addEventListener('canplay', () => { $('#anSp').hidden = true; });
  v.addEventListener('volumechange', setVol);
  v.addEventListener('ended', () => { save(true); if (r.next && autoNext && !pl.classList.contains('mini')) goEp(r.next); });
  v.addEventListener('error', () => {
    if (!lastOk || !v.getAttribute('src')) return;
    const L = curLink(), er = $('#anEr');
    // v60: gagal -> otomatis coba alamat video berikutnya (proxy > Drive API > unduhan langsung)
    if (L.srcs && sIdx < L.srcs.length - 1) { sIdx++; $('#anSp').hidden = false; v.src = L.srcs[sIdx]; v.load(); return; }
    lastOk = false; $('#anSp').hidden = true;
    // v60: semua alamat langsung gagal -> pemutar bawaan Drive ditampilkan DI DALAM halaman ini (tanpa tab baru)
    if (L.server === 'Drive' && L.embed && !autoEmb) { autoEmb = true; useEmbed(L.embed); return; }
    er.innerHTML = `<p><b>Video tidak bisa dimuat.</b></p><p class="hint">${L.server === 'Drive' ? 'Pastikan file Drive dibagikan “Siapa saja yang memiliki link”. Kalau sudah, kemungkinan file kena batas unduhan Drive (terlalu banyak penonton); coba lagi beberapa saat lagi.' : 'Link video ini tidak bisa diputar.'}</p><div class="row"><button type="button" class="mini" id="anRetry">Coba lagi</button>${L.embed ? `<button type="button" class="mini" id="anEmb">Pemutar ${esc(L.server)}</button>` : ''}${altBtns()}${L.server === 'Drive' ? '' : `<a class="mini" href="${esc(L.buka)}" target="_blank" rel="noopener">Buka link</a>`}</div>`;
    er.hidden = false;
    $('#anRetry').onclick = () => { pendingT = v.currentTime || pendingT; setSource(false); };
    const eb = $('#anEmb'); if (eb) eb.onclick = () => useEmbed(L.embed);
  });
  $('#anEr').addEventListener('click', e => {
    const b = e.target.closest('[data-srv]'); if (!b) return;
    srv = b.dataset.srv; try { localStorage.setItem('anime_srv', srv); } catch (x) { /* abaikan */ }
    setSource(true);
  });
  /* pemutar bawaan Drive: kotak diberi tinggi cukup (UI Drive butuh ruang) + bilah sendiri di atas supaya tidak menutupi kontrolnya */
  function useEmbed(url) {
    v.pause(); $('#anEr').hidden = true; ui.hidden = true; $('#anTap').hidden = true; $('#anSp').hidden = true;
    pl.classList.add('emb');
    const bar = document.createElement('div'); bar.className = 'an-embbar';
    bar.innerHTML = '<button type="button" data-e="back">‹ Pemutar AnimeLynn</button><button type="button" data-e="fs">Layar penuh</button>';
    const f = document.createElement('iframe'); f.className = 'an-emb'; f.src = url; f.allow = 'autoplay; fullscreen'; f.setAttribute('allowfullscreen', ''); f.setAttribute('scrolling', 'no'); f.title = 'Pemutar Drive';
    bar.onclick = e => {
      const b = e.target.closest('[data-e]'); if (!b) return;
      if (b.dataset.e === 'fs') return fullscreen();
      f.remove(); bar.remove(); pl.classList.remove('emb'); ui.hidden = false; $('#anTap').hidden = false; setSource(false);
    };
    pl.append(bar, f);
  }

  /* v87: kecepatan putar (x0,25 - x3, tersimpan di perangkat) + tahan layar sisi kanan saat layar penuh = x2 selama ditahan */
  const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3], rfmt = x => x.toLocaleString('id-ID');
  let rate = 1; try { const s0 = +localStorage.getItem('anime_rate'); if (RATES.includes(s0)) rate = s0; } catch (e) { /* abaikan */ }
  const setRate = x => {
    rate = x; v.defaultPlaybackRate = x; v.playbackRate = x;
    const bx = $('#anBX'); bx.textContent = '×' + rfmt(x); bx.classList.toggle('on', x !== 1);
    try { localStorage.setItem('anime_rate', String(x)); } catch (e) { /* abaikan */ }
  };
  setRate(rate);
  let holdTm = 0, holdOn = false, holdX = 0, holdY = 0, holdUntil = 0;
  const holdEnd = () => {
    clearTimeout(holdTm); holdTm = 0;
    if (holdOn) { holdOn = false; holdUntil = Date.now() + 450; v.playbackRate = rate; const h = $('#anHold'); if (h) h.hidden = true; }   // dilepas: kembali ke kecepatan pilihan (bawaan x1)
  };
  const tapEl = $('#anTap');
  tapEl.addEventListener('pointerdown', e => {
    if (!fsEl() || e.button > 0) return;
    const rc = pl.getBoundingClientRect(); if ((e.clientX - rc.left) < rc.width / 2) return;          // hanya separuh kanan layar
    holdX = e.clientX; holdY = e.clientY; clearTimeout(holdTm);
    holdTm = setTimeout(() => {
      holdTm = 0; if (v.paused || !fsEl()) return;
      holdOn = true; v.playbackRate = 2; $('#anHold').hidden = false;
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) { /* abaikan */ }
    }, 380);
  });
  tapEl.addEventListener('pointermove', e => { if (holdTm && Math.hypot(e.clientX - holdX, e.clientY - holdY) > 14) { clearTimeout(holdTm); holdTm = 0; } });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => tapEl.addEventListener(t, holdEnd));
  tapEl.addEventListener('contextmenu', e => { if (fsEl()) e.preventDefault(); });
  pl.addEventListener('fullscreenchange', holdEnd); pl.addEventListener('webkitfullscreenchange', holdEnd);

  /* kontrol */
  const skip = d => {
    if (!dur) return; v.currentTime = Math.min(dur, Math.max(0, v.currentTime + d)); showUi();
    const fl = $(d < 0 ? '#anFl' : '#anFr'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
  };
  const toggle = () => { if (v.paused) v.play().catch(() => {}); else v.pause(); };
  $('#anPp').onclick = toggle; $('#anB10').onclick = () => skip(-10); $('#anF10').onclick = () => skip(10);
  let lastT = 0, lastSide = 0, tapTm = 0;
  $('#anTap').onclick = e => {
    if (Date.now() < holdUntil) return;
    const rc = pl.getBoundingClientRect(), side = (e.clientX - rc.left) < rc.width / 2 ? -1 : 1, now = Date.now();
    if (now - lastT < 320 && side === lastSide) { clearTimeout(tapTm); lastT = 0; skip(side * 10); return; }
    lastT = now; lastSide = side; clearTimeout(tapTm);
    tapTm = setTimeout(() => { if (ui.classList.contains('show') && !v.paused) hideUi(); else showUi(); }, 320);
  };
  $('#anSk').oninput = e => { seekDrag = true; if (dur) { const t = e.target.value / 1000 * dur; $('#anCur').textContent = anT(t); } showUi(); };
  $('#anSk').onchange = e => { if (dur) v.currentTime = e.target.value / 1000 * dur; seekDrag = false; };

  const openPop = kind => {
    if (popKind === kind) return closePop();
    popKind = kind; pop.hidden = false; pop.classList.toggle('spd', kind === 'spd'); ui.classList.add('show'); clearTimeout(hideTm);
    if (kind === 'res') {
      pop.innerHTML = avail.slice().reverse().map(q => `<button type="button" data-q="${q}" class="${q === res ? 'on' : ''}">${q}p${q === res ? ' ✓' : ''}</button>`).join('');
    } else if (kind === 'srv') {
      pop.innerHTML = srvList(res).map(n => `<button type="button" data-srv="${esc(n)}" class="${n === srv ? 'on' : ''}">${esc(n)}${n === srv ? ' ✓' : ''}</button>`).join('');
    } else if (kind === 'vol') {
      pop.innerHTML = `<label>Suara <input type="range" min="0" max="100" value="${v.muted ? 0 : Math.round(v.volume * 100)}" id="anRv"></label><button type="button" id="anMu">${v.muted ? 'Nyalakan suara' : 'Bisukan'}</button>`;
      $('#anRv').oninput = e => { v.muted = false; v.volume = e.target.value / 100; };
      $('#anMu').onclick = () => { v.muted = !v.muted; $('#anMu').textContent = v.muted ? 'Nyalakan suara' : 'Bisukan'; };
    } else if (kind === 'spd') {
      pop.innerHTML = RATES.map(s => `<button type="button" data-sp="${s}" class="${s === rate ? 'on' : ''}">×${rfmt(s)}</button>`).join('');
    } else {
      pop.innerHTML = `<label>Kecerahan <input type="range" min="30" max="160" value="${Math.round(bright * 100)}" id="anRb"></label><button type="button" id="anBr0">Normal</button>`;
      const set = x => { bright = x; dim(x); try { localStorage.setItem('anime_br', String(x)); } catch (e) { /* abaikan */ } };
      $('#anRb').oninput = e => set(e.target.value / 100);
      $('#anBr0').onclick = () => { set(1); $('#anRb').value = 100; };
    }
  };
  $('#anBR').onclick = () => openPop('res'); $('#anBS').onclick = () => openPop('srv'); $('#anBV').onclick = () => openPop('vol'); $('#anBL').onclick = () => openPop('br'); $('#anBX').onclick = () => openPop('spd');
  pop.onclick = e => {
    const sp = e.target.closest('[data-sp]'); if (sp) { setRate(+sp.dataset.sp); closePop(); showUi(); return; }
    const sb = e.target.closest('[data-srv]');
    if (sb) { srv = sb.dataset.srv; try { localStorage.setItem('anime_srv', srv); } catch (x) { /* abaikan */ } closePop(); setSource(true); showUi(); return; }
    const b = e.target.closest('[data-q]'); if (!b) return;
    res = +b.dataset.q; srv = pickSrv(res); try { localStorage.setItem('anime_res', String(res)); } catch (x) { /* abaikan */ }
    closePop(); setSource(true); showUi();
  };

  const paintLike = () => { $('#anBLk').innerHTML = `${anIc('heart', liked)}<span id="anLkN">${likes}</span>`; };
  $('#anBLk').onclick = async () => {
    if (guest()) return;
    const x = await anCall('anime_like', { p_ep: E.id }, true); if (x.error) return anToast(anErrTxt(x));
    liked = x.liked; likes = +x.likes; paintLike();
  };
  $('#anBF').onclick = async () => {
    if (guest()) return;
    const x = await anCall('anime_fav_ep', { p_ep: E.id }, true); if (x.error) return anToast(anErrTxt(x));
    fav = x.fav; $('#anBF').innerHTML = anIc('star', fav); anToast(fav ? 'Episode masuk favorit' : 'Episode dihapus dari favorit');
  };
  const sh = $('#anSh');
  // v84: komentar. Di layar penuh, video mengecil ke kiri dan komentar jadi panel vertikal di kanan (class fs + cm di .an-pl, diatur CSS)
  const komOpen = open => { sh.hidden = !open; pl.classList.toggle('cm', open); if (open) anKomen($('#anShB'), A.id, () => ({ n: E.nomor, s: E.season })); };
  $('#anBK').onclick = () => komOpen(sh.hidden);
  $('#anShX').onclick = () => komOpen(false);
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsSync = () => pl.classList.toggle('fs', !!fsEl());
  pl.addEventListener('fullscreenchange', fsSync); pl.addEventListener('webkitfullscreenchange', fsSync);
  fsSync(); if (wasCm) komOpen(true);
  // v84: episode sebelumnya / berikutnya + auto lanjut (on/off, tersimpan di perangkat; bawaan On)
  // pindah episode: kalau sedang layar penuh, diganti di tempat (layar penuh dan panel komentar tetap); kalau tidak, pindah halaman biasa
  const goEp = id => {
    if (!id) return; save(); anPlayNext = true;
    if (fsEl() === pl) { history.replaceState(null, '', '#anime/e/' + id); anPlayer(id, pl); }
    else location.hash = '#anime/e/' + id;
  };
  $('#anPrev').onclick = () => goEp(r.prev); $('#anNext').onclick = () => goEp(r.next);
  const paintAuto = () => { const b = $('#anBA'); b.textContent = 'Auto ' + (autoNext ? 'On' : 'Off'); b.classList.toggle('on', autoNext); b.setAttribute('aria-pressed', String(autoNext)); b.title = 'Lanjut otomatis ke episode berikutnya saat selesai'; };
  $('#anBA').onclick = () => { autoNext = !autoNext; try { localStorage.setItem('anime_auto', autoNext ? '1' : '0'); } catch (e) { /* abaikan */ } paintAuto(); anToast(autoNext ? 'Auto lanjut: On' : 'Auto lanjut: Off'); };
  paintAuto();
  const fullscreen = () => {
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const go = pl.requestFullscreen || pl.webkitRequestFullscreen;
    if (go) { const p = go.call(pl); if (p && p.then) p.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* abaikan */ } }).catch(() => {}); }
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  };
  $('#anBFs').onclick = fullscreen;
  // v320: jendela mengambang. Browser desktop -> Picture-in-Picture asli; aplikasi / HP -> jendela mini di dalam situs yang tetap ada saat pindah halaman
  $('#anBMini').onclick = async () => {
    if (document.pictureInPictureEnabled && !window.mochiDl && v.requestPictureInPicture && !pl.classList.contains('emb')) {
      try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await v.requestPictureInPicture(); return; } catch (e) { /* jatuh ke jendela mini */ }
    }
    if (anPl) anPl.forceMini = true;
    location.hash = '#anime/a/' + A.id;
  };

  /* simpan posisi (lokal selalu, server kalau sudah masuk) */
  function save(force) {
    if (!v.duration || !isFinite(v.duration)) return;
    const rec = { id: E.id, anime_id: A.id, season: E.season, nomor: E.nomor, judul: E.judul, anime_judul: A.judul, poster: A.poster, detik: Math.floor(v.currentTime), durasi: Math.floor(v.duration), t: Date.now() };
    if (rec.detik < 5 && !force) return;
    anLtPut(rec);
    if (anLogged()) anCall('anime_lanjut_simpan', { p_ep: E.id, p_detik: rec.detik, p_durasi: rec.durasi }, true)
      .then(x => { if (x && x.saldo > 0) anToast(`Lvl ${x.lvl} · +Rp${(+x.saldo).toLocaleString('id-ID')} Saldo Mochi`); });   // v86: hadiah saldo tiap naik level
  }
  const keys = e => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '') && e.target.type !== 'range') return;
    if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowLeft') skip(-10); else if (e.key === 'ArrowRight') skip(10);
    else if (e.key === 'm') v.muted = !v.muted; else if (e.key === 'f') fullscreen();
  };
  const hide = () => save();
  document.addEventListener('keydown', keys); window.addEventListener('pagehide', hide);
  const timer = setInterval(() => { if (!v.isConnected) { clearInterval(timer); return; } if (!v.paused) save(); }, 15000);
  anPl = { v, save, keys, hide, timer, pl, epId: E.id, judul: `${A.judul} · ${epName}` };
  if (typeof anRoomHook === 'function') anRoomHook(v, E);

  setPp(); setVol(); setSource(false);

  /* daftar episode + komentar di bawah pemutar */
  anKomen($('#anKm'), A.id, () => ({ n: E.nomor, s: E.season }));
  const d = await anCall('anime_detail', { p_id: A.id }, true);
  if (Array.isArray(d.episode) && $('#anEps')) anSeasonUI($('#anSn'), $('#anEps'), d.episode, E.season || 1, E.id, null);
}

/* ---------- Panel Owner ---------- */
const anVal = id => (document.getElementById(id) || {}).value || '';
async function anOwner(id) {
  const back = '<a class="back" href="#anime">AnimeLynn</a>';
  if (!isOwner()) { app.innerHTML = `<div class="ani">${back}<section class="notice"><h2>Panel Owner</h2><p>Khusus Owner. Tekan tombol Owner di atas lalu login.</p></section></div>`; return; }
  return id ? anOwnerEps(id) : anOwnerList();
}
async function anOwnerList() {
  app.innerHTML = '<p class="note">Memuat…</p>';
  const l = await anCall('anime_list', { p_urut: 'abjad', p_limit: 200 });
  if (location.hash !== '#anime/owner') return;
  const form = a => `<form class="notice an-form" id="anAf"><h2>${a.id ? 'Ubah anime' : 'Tambah anime'}</h2>
    <label class="fld">Judul<input id="afJ" maxlength="150" required value="${esc(a.judul || '')}"></label>
    <label class="fld">Link poster (gambar atau Drive)<input id="afP" inputmode="url" placeholder="https://…" value="${esc(a.poster || '')}"></label>
    <label class="fld">Genre (pisah koma)<input id="afG" placeholder="aksi, komedi, fantasi" value="${esc((a.genre || []).join(', '))}"></label>
    <label class="fld">Status<select id="afS"><option value="ongoing"${a.status !== 'tamat' ? ' selected' : ''}>On-going</option><option value="tamat"${a.status === 'tamat' ? ' selected' : ''}>Tamat</option></select></label>
    <label class="fld">Tahun<input id="afT" type="number" min="1950" max="2100" value="${a.tahun || ''}"></label>
    <div class="an-2b"><label class="fld">Hari tayang<select id="afH"><option value="">— belum ada —</option>${AN_HARI.slice(1).map((n, i) => `<option value="${i + 1}"${a.hari === i + 1 ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label class="fld">Jam tayang (WIB)<input id="afM" type="time" value="${esc(a.jam || '')}"></label></div>
    <label class="fld">Sinopsis<textarea id="afD" rows="4" maxlength="3000">${esc(a.sinopsis || '')}</textarea></label>
    <label class="fld">Link Batch / Full Eps (Google Drive, boleh kosong)<textarea id="afB" rows="3" placeholder="Season 1 720p | https://drive.google.com/drive/folders/…&#10;https://drive.google.com/file/d/…/view">${esc(a.batch || '')}</textarea></label>
    <p class="hint">Satu baris satu link, maksimal 12. Boleh diberi nama di depan dengan tanda | (contoh: Season 1 720p | link). Hanya link Google Drive (file atau folder; bagikan “Siapa saja yang memiliki link”). Tombolnya muncul di halaman anime dan dibuka di tab baru. Download per episode tidak perlu diisi di sini: memakai link Drive tiap resolusi di menu Episode.</p>
    <p class="err" id="afE" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="afX">Batal</button><button class="btn">Simpan</button></div></form>`;
  app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a><div class="an-head"><h1>Panel Owner</h1><button type="button" class="btn" id="anAdd">+ Tambah anime</button></div>
    <p class="row"><a class="mini" href="#anime/owner/storage">Storage Supabase</a><a class="mini" href="#anime/owner/role">Level & Logo</a></p>
    <div id="anFormBox"></div>
    ${Array.isArray(l) ? (l.length ? `<div class="an-ol">${l.map(a => `<div class="an-or" data-id="${a.id}"><span><b>${esc(a.judul)}</b><small>${a.jml_ep} episode${+a.jml_season > 1 ? ' · ' + a.jml_season + ' season' : ''} · ${a.status === 'tamat' ? 'Tamat' : 'On-going'}${a.hari ? ' · ' + esc(anJadwal(a)) : ''}</small></span><span class="row"><a class="mini" href="#anime/owner/${a.id}">Episode</a><button type="button" class="mini" data-a="ubah">Ubah</button><button type="button" class="mini danger" data-a="hapus">Hapus</button></span></div>`).join('')}</div>` : '<p class="note">Belum ada anime. Tekan “Tambah anime”.</p>') : `<section class="notice"><p>${esc(anErrTxt(l))}</p></section>`}</div>`;
  const box = $('#anFormBox');
  const open = a => {
    box.innerHTML = form(a); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#afX').onclick = () => { box.innerHTML = ''; };
    $('#anAf').onsubmit = async e => {
      e.preventDefault();
      const badB = anVal('afB').split(/\r?\n/).map(s => s.trim()).filter(s => s && !anBatch(s).length)[0];
      if (badB) { $('#afE').textContent = 'Link batch harus link Google Drive (https://drive.google.com/… atau https://docs.google.com/…). Baris bermasalah: ' + badB.slice(0, 60); return; }
      const r = await anCall('anime_owner_simpan', { p_data: { id: a.id || null, judul: anVal('afJ'), poster: anVal('afP'), genre: anVal('afG'), status: anVal('afS'), tahun: anVal('afT'), hari: anVal('afH'), jam: anVal('afM'), sinopsis: anVal('afD'), batch: anVal('afB') } });
      if (r.error) { $('#afE').textContent = anErrTxt(r); return; }
      anToast('Tersimpan'); anOwnerList();
    };
  };
  $('#anAdd').onclick = () => open({});
  const lst = document.querySelector('.an-ol');
  if (lst) lst.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const aid = +b.closest('.an-or').dataset.id;
    if (b.dataset.a === 'hapus') {
      if (!(await konfirm('Hapus anime ini beserta semua episode dan komentarnya?'))) return;
      const r = await anCall('anime_owner_hapus', { p_id: aid }); if (r.error) return anToast(anErrTxt(r)); anToast('Dihapus'); return anOwnerList();
    }
    const d = await anCall('anime_detail', { p_id: aid }); if (d.error) return anToast(anErrTxt(d));
    open(Object.assign({ id: aid }, d.anime));
  };
}
async function anOwnerEps(aid) {
  app.innerHTML = '<p class="note">Memuat…</p>';
  const [d, el, sl] = await Promise.all([anCall('anime_detail', { p_id: aid }), anCall('anime_owner_ep_list', { p_id: aid }), anCall('anime_storage_list')]);
  if (location.hash !== '#anime/owner/' + aid) return;
  if (d.error || el.error) { app.innerHTML = `<div class="ani"><a class="back" href="#anime/owner">Panel Owner</a><section class="notice"><p>${esc(anErrTxt(d.error ? d : el))}</p></section></div>`; return; }
  const eps = anArr(el.list), bySeason = {};
  eps.forEach(e => { (bySeason[e.season || 1] = bySeason[e.season || 1] || []).push(e); });
  const seasonKeys = Object.keys(bySeason).sort((x, y) => x - y), maxS = Math.max(1, ...seasonKeys.map(Number));
  app.innerHTML = `<div class="ani"><a class="back" href="#anime/owner">Panel Owner</a><h1>${esc(d.anime.judul)}</h1>
    <form class="notice an-form" id="anEf"><h2 id="efH">Tambah episode</h2><input type="hidden" id="efId">
      <div class="an-3"><label class="fld">Season<input id="efS" inputmode="numeric" value="1" required></label><label class="fld">Nomor<input id="efN" inputmode="decimal" placeholder="1" required></label><label class="fld">Judul episode (boleh kosong)<input id="efJ" maxlength="150"></label></div>
      <div class="row"><button type="button" class="mini" id="efSn">+ Season baru</button></div>
      ${AN_RES.map(q => `<label class="fld">Link ${q}p<textarea id="ef${q}" rows="2" placeholder="https://drive.google.com/file/d/…/view&#10;https://drive.proton.me/urls/…#…"></textarea></label>`).join('')}
      <p class="hint">Server dikenali otomatis dari alamat link. Satu resolusi boleh punya beberapa link (satu baris satu link, mis. Drive di baris 1 dan Proton di baris 2); pemutar menampilkan tombol Server. Drive: bagikan file “Siapa saja yang memiliki link”, tempel link /view. Proton: link berbentuk drive.proton.me/urls/… lengkap dengan bagian # di belakangnya; Proton dibuka di tab baru karena tidak bisa diputar langsung. Resolusi yang dikosongkan tidak muncul di pemutar.</p>
      <p class="err" id="efE" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="efX" hidden>Batal ubah</button><button class="btn">Simpan episode</button></div></form>
    ${anPickerHtml(anArr(sl.list))}
    <form class="notice an-form" id="anBf"><h2>Tambah banyak sekaligus</h2>
      <label class="fld">Season untuk semua baris<input id="bfS" inputmode="numeric" value="1"></label>
      <p class="hint">Satu baris satu episode: <b>nomor | link360 | link480 | link720 | link1080</b>. Boleh dikosongkan (contoh: 3 | | | link720 |). Satu kolom boleh berisi beberapa link dipisah spasi (Drive dan Proton). Kalau hanya satu kolom terisi, dipakai untuk 720p. Nomor yang sudah ada akan ditimpa.</p>
      <textarea id="bfT" rows="5" placeholder="1 | | | https://drive.google.com/file/d/…/view |"></textarea>
      <p class="err" id="bfE" role="alert"></p><div class="row"><button class="btn">Simpan semua</button></div></form>
    <h2 class="an-h2">Episode (${eps.length})</h2>
    ${eps.length ? `<div id="anEl">${seasonKeys.map(k => `<h3 class="an-h3">Season ${k} · ${bySeason[k].length} episode</h3><div class="an-ol">${bySeason[k].map(e => `<div class="an-or" data-id="${e.id}"><span><b>Episode ${anNo(e.nomor)}</b><small>${esc(e.judul || '')} ${AN_RES.filter(q => e['l' + q]).map(q => q + 'p').join(' ')}</small></span><span class="row"><button type="button" class="mini" data-a="ubah">Ubah</button><button type="button" class="mini danger" data-a="hapus">Hapus</button></span></div>`).join('')}</div>`).join('')}</div>` : '<p class="note">Belum ada episode.</p>'}</div>`;

  const reset = () => { $('#anEf').reset(); $('#efId').value = ''; $('#efH').textContent = 'Tambah episode'; $('#efX').hidden = true; };
  $('#efX').onclick = reset;
  $('#efSn').onclick = () => { $('#efS').value = maxS + 1; $('#efN').value = 1; $('#efN').focus(); };
  $('#anEf').onsubmit = async e => {
    e.preventDefault();
    const n = parseFloat(anVal('efN').replace(',', '.'));
    if (isNaN(n)) { $('#efE').textContent = 'Nomor episode harus angka.'; return; }
    const bad = anCekLink(AN_RES.map(q => anVal('ef' + q)).join(' ')); if (bad) { $('#efE').textContent = bad; return; }
    const r = await anCall('anime_owner_ep_simpan', { p_data: { id: anVal('efId') || null, anime_id: aid, season: parseInt(anVal('efS'), 10) || 1, nomor: n, judul: anVal('efJ'), l360: anVal('ef360'), l480: anVal('ef480'), l720: anVal('ef720'), l1080: anVal('ef1080') } });
    if (r.error) { $('#efE').textContent = anErrTxt(r); return; }
    anToast('Tersimpan'); anOwnerEps(aid);
  };
  $('#anBf').onsubmit = async e => {
    e.preventDefault();
    const rows = [];
    for (const ln of anVal('bfT').split(/\r?\n/)) {
      if (!ln.trim()) continue;
      const p = ln.split(/\s*\|\s*|\t/).map(x => x.trim()), n = parseFloat((p[0] || '').replace(',', '.'));
      if (isNaN(n)) continue;
      const links = p.slice(1, 5);
      const o = { anime_id: aid, season: parseInt(anVal('bfS'), 10) || 1, nomor: n, judul: '', l360: '', l480: '', l720: '', l1080: '' };
      if (links.filter(Boolean).length === 1 && p.length === 2) o.l720 = links[0];
      else { o.l360 = links[0] || ''; o.l480 = links[1] || ''; o.l720 = links[2] || ''; o.l1080 = links[3] || ''; }
      rows.push(o);
    }
    if (!rows.length) { $('#bfE').textContent = 'Tidak ada baris yang valid.'; return; }
    const bad = anCekLink(anVal('bfT')); if (bad) { $('#bfE').textContent = bad; return; }
    const r = await anCall('anime_owner_ep_simpan', { p_data: rows });
    if (r.error) { $('#bfE').textContent = anErrTxt(r); return; }
    anToast(r.n + ' episode tersimpan'); anOwnerEps(aid);
  };
  anPickerInit(anArr(sl.list), aid);
  const lst = $('#anEl');
  if (lst) lst.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const row = b.closest('.an-or'), ep = eps.find(x => x.id === +row.dataset.id); if (!ep) return;
    if (b.dataset.a === 'hapus') {
      if (!(await konfirm('Hapus episode ' + anNo(ep.nomor) + '?'))) return;
      const r = await anCall('anime_owner_ep_hapus', { p_id: ep.id }); if (r.error) return anToast(anErrTxt(r)); anToast('Dihapus'); return anOwnerEps(aid);
    }
    $('#efId').value = ep.id; $('#efS').value = ep.season || 1; $('#efN').value = anNo(ep.nomor); $('#efJ').value = ep.judul || '';
    AN_RES.forEach(q => { $('#ef' + q).value = ep['l' + q] || ''; });
    $('#efH').textContent = 'Ubah episode ' + anEpL(ep.season, ep.nomor); $('#efX').hidden = false; $('#anEf').scrollIntoView({ behavior: 'smooth' });
  };
}

/* ---------- Chat Global AnimeLynn (Channel 1 & 2) ---------- */
function anChatView() {
  const box = $('#anBody'); if (!box) return;
  anCh.last = 0; anCh.reply = null;
  document.body.classList.add('an-chatfs');
  box.innerHTML = `<div class="an-cfs"><div class="an-cfs-h"><button type="button" class="mini" data-go="home">‹ Kembali</button><b>Chat Global</b><div class="an-chips sm" id="anChC">${[1, 2].map(c => `<button type="button" class="an-chip" data-ch="${c}" aria-pressed="${anCh.ch === c}">Ch ${c}</button>`).join('')}</div></div>
    <div class="an-chat"><div class="chat-list an-cl" id="anCl" aria-live="polite"><p class="chat-empty">Memuat…</p></div>
      <div class="chat-form"><div class="reply-bar" id="anRb" hidden><span id="anRt"></span><button type="button" id="anRx" aria-label="Batal balas">×</button></div>
        <p class="err" id="anCe" role="alert"></p>
        <form class="an-cf" id="anCf" autocomplete="off"><input id="anCm" maxlength="500" aria-label="Pesan" placeholder="${anLogged() ? 'Tulis pesan ke Channel ' + anCh.ch + '…' : 'Masuk dulu untuk ikut ngobrol'}"${anLogged() ? '' : ' readonly'}><button class="btn">Kirim</button></form></div></div>
    </div>`;
  const inp = $('#anCm');
  const setReply = x => { anCh.reply = x; $('#anRb').hidden = !x; $('#anRt').textContent = x ? `Membalas ${x.nama}: ${x.teks}` : ''; };
  inp.onfocus = () => { if (!anLogged()) { inp.blur(); anLogin(); } };
  $('#anRx').onclick = () => setReply(null);
  $('#anChC').onclick = e => {
    const b = e.target.closest('[data-ch]'); if (!b || +b.dataset.ch === anCh.ch) return;
    anCh.ch = +b.dataset.ch; try { localStorage.setItem('anime_ch', String(anCh.ch)); } catch (x) { /* abaikan */ }
    document.querySelectorAll('#anChC .an-chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.ch === anCh.ch)));
    anCh.last = 0; setReply(null); $('#anCl').innerHTML = '<p class="chat-empty">Memuat…</p>';
    if (anLogged()) inp.placeholder = 'Tulis pesan ke Channel ' + anCh.ch + '…';
    anChatKick(true);
  };
  $('#anCf').onsubmit = async e => {
    e.preventDefault(); $('#anCe').textContent = '';
    if (!anLogged()) return anLogin();
    const t = inp.value.trim(); if (!t) return;
    const r = await anCall('anime_chat_kirim', { p_channel: anCh.ch, p_isi: t, p_balas: anCh.reply ? anCh.reply.id : null }, true);
    if (r.error) { $('#anCe').textContent = anErrTxt(r); return; }
    inp.value = ''; setReply(null); anChatKick(false);
  };
  $('#anCl').onclick = async e => {
    const row = e.target.closest('.msg-row'); if (!row) return;
    const q = e.target.closest('.quote');
    if (q) {
      const t = $(`#anCl .msg-row[data-id="${+q.dataset.to}"]`);
      if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1200); }
      return;
    }
    const nb = e.target.closest('.nm-btn');
    if (nb) { inp.value = (inp.value && !/\s$/.test(inp.value) ? inp.value + ' ' : inp.value) + '@' + nb.dataset.tag + ' '; if (anLogged()) inp.focus(); return; }
    const b = e.target.closest('.msg-btn'); if (!b) return;
    if (b.dataset.a === 'reply') {
      if (!anLogged()) return anLogin();
      setReply({ id: +row.dataset.id, nama: row.dataset.u, teks: row.dataset.t }); inp.focus();
    } else if (b.dataset.a === 'del') {
      if (!(await konfirm('Hapus pesan ini?'))) return;
      const r = await anCall('anime_chat_hapus', { p_id: +row.dataset.id }, true);
      if (r.error) anToast(anErrTxt(r)); else row.remove();
    }
  };
  anChatKick(true);
}
function anChatKick(first) { const lt = ++anChLoop; clearTimeout(anChTimer); anChatPoll(lt, first); }
async function anChatPoll(lt, first) {
  if (lt !== anChLoop) return;
  const box = $('#anCl'); if (!box || !box.isConnected) return;
  const ch = anCh.ch;
  const r = await anCall('anime_chat_baca', { p_channel: ch, p_after: anCh.last }, true);
  if (lt !== anChLoop || !$('#anCl') || ch !== anCh.ch) return;
  if (r && Array.isArray(r.pesan)) {
    if (first && !r.pesan.length) box.innerHTML = `<p class="chat-empty">Belum ada pesan di Channel ${ch}. Mulai obrolannya!</p>`;
    anChatAdd(r.pesan);
  } else if (first) box.innerHTML = `<p class="chat-empty">${esc(anErrTxt(r))}</p>`;
  anChTimer = setTimeout(() => anChatPoll(lt, false), document.hidden ? 8000 : 3000);
}
function anChatAdd(list) {
  if (!list.length) return;
  const box = $('#anCl'); if (!box) return;
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const empty = box.querySelector('.chat-empty'); if (empty) empty.remove();
  const pps = [], owner = isOwner();
  for (const m of list) {
    if (m.id <= anCh.last) continue;
    anCh.last = m.id; pps.push({ uid: m.uid, pv: m.pv });
    const el = document.createElement('div');
    el.className = 'msg-row' + (m.mine ? ' mine' : '');
    el.dataset.id = m.id; el.dataset.u = m.username; el.dataset.t = String(m.isi).slice(0, 80);
    const quote = m.balas_nama ? `<div class="quote" data-to="${+m.balas_ke || 0}"><b>${esc(m.balas_nama)}</b><span>${esc(m.balas_teks || '')}</span></div>` : '';
    el.innerHTML = avaHtml(m.uid, m.username)
      + `<div class="msg${mentionsMe(m.isi) ? ' mention' : ''}"><div class="msg-meta"><button type="button" class="nm-btn" data-tag="${esc(m.o ? 'mochilyn' : m.username)}">${nameHtml(m.username, m.role)}</button>${anLvlTag(m)}<time>${esc(fmtTime(m.created_at))}</time></div>`
      + `${quote}<p>${fmtText(m.isi)}</p><div class="msg-act"><button type="button" class="msg-btn" data-a="reply">Balas</button>${m.mine || owner ? '<button type="button" class="msg-btn del" data-a="del">Hapus</button>' : ''}</div></div>`;
    box.appendChild(el);
  }
  loadPps(pps);
  if (stick) box.scrollTop = box.scrollHeight;
}

/* ---------- Storage Supabase (akun Supabase lain) ---------- */
const anStBase = p => String(p.url || '').trim().replace(/\/+$/, '');
const anStHead = p => { const h = { apikey: p.kunci }; if (/^eyJ/.test(p.kunci)) h.Authorization = 'Bearer ' + p.kunci; return h; };
const anStPath = n => String(n).split('/').map(encodeURIComponent).join('/');
const anStPub = (p, n) => `${anStBase(p)}/storage/v1/object/public/${encodeURIComponent(p.bucket)}/${anStPath(n)}`;
const anSize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
async function anStErr(r) { try { const j = await r.json(); return j.message || j.error || ('HTTP ' + r.status); } catch (e) { return 'HTTP ' + r.status; } }
async function anStFiles(p) {
  let r;
  try {
    r = await fetch(`${anStBase(p)}/storage/v1/object/list/${encodeURIComponent(p.bucket)}`, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, anStHead(p)),
      body: JSON.stringify({ prefix: '', limit: 200, offset: 0, sortBy: { column: 'created_at', order: 'desc' } })
    });
  } catch (e) { throw new Error('Tidak bisa terhubung. Cek Project URL dan koneksi.'); }
  if (!r.ok) throw new Error(await anStErr(r));
  return (await r.json()).filter(x => x && x.id);
}
function anStUp(p, file, name, onProg) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${anStBase(p)}/storage/v1/object/${encodeURIComponent(p.bucket)}/${anStPath(name)}`);
    const h = anStHead(p); Object.keys(h).forEach(k => x.setRequestHeader(k, h[k]));
    x.setRequestHeader('Content-Type', file.type || 'video/mp4'); x.setRequestHeader('x-upsert', 'false'); x.setRequestHeader('cache-control', 'max-age=31536000');
    x.upload.onprogress = e => { if (e.lengthComputable && onProg) onProg(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return ok();
      let m = 'HTTP ' + x.status; try { const j = JSON.parse(x.responseText); m = j.message || j.error || m; } catch (e) { /* abaikan */ }
      no(new Error(m));
    };
    x.onerror = () => no(new Error('Unggah gagal (koneksi putus).'));
    x.send(file);
  });
}
async function anStDel(p, name) {
  const r = await fetch(`${anStBase(p)}/storage/v1/object/${encodeURIComponent(p.bucket)}/${anStPath(name)}`, { method: 'DELETE', headers: anStHead(p) });
  if (!r.ok) throw new Error(await anStErr(r));
}
const anStSafe = n => String(n || 'video').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || 'video';
const anStName = f => Date.now().toString(36) + '-' + anStSafe(f.name);
const anStOk = f => /\.(mp4|webm)$/i.test(f.name) && (!f.type || /^video\/(mp4|webm)$/.test(f.type));
async function anCopy(t) { try { await navigator.clipboard.writeText(t); anToast('Link disalin'); } catch (e) { prompt('Salin link ini:', t); } }

async function anOwnerStorage() {
  const back = '<a class="back" href="#anime/owner">Panel Owner</a>';
  if (!isOwner()) { app.innerHTML = `<div class="ani">${back}<section class="notice"><h2>Storage Supabase</h2><p>Khusus Owner. Login Owner dulu.</p></section></div>`; return; }
  app.innerHTML = '<p class="note">Memuat…</p>';
  const r = await anCall('anime_storage_list');
  if (location.hash !== '#anime/owner/storage') return;
  if (r.error) { app.innerHTML = `<div class="ani">${back}<section class="notice"><p>${esc(anErrTxt(r))}</p></section></div>`; return; }
  const list = anArr(r.list);
  const mask = k => String(k).slice(0, 14) + '…';
  const form = p => `<form class="notice an-form" id="stF"><h2>${p.id ? 'Ubah storage' : 'Tambah storage'}</h2>
    <label class="fld">Nama (bebas, mis. Akun 1)<input id="stN" maxlength="40" required value="${esc(p.label || '')}"></label>
    <label class="fld">Project URL<input id="stU" inputmode="url" autocomplete="off" placeholder="https://abcdxyz.supabase.co" required value="${esc(p.url || '')}"></label>
    <label class="fld">Publishable key<input id="stK" autocomplete="off" spellcheck="false" placeholder="sb_publishable_…" required value="${esc(p.kunci || '')}"></label>
    <label class="fld">Bucket<input id="stB" maxlength="63" value="${esc(p.bucket || 'anime')}"></label>
    <p class="err" id="stE" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="stT">Tes koneksi</button><button type="button" class="btn ghost" id="stX">Batal</button><button class="btn">Simpan</button></div></form>`;
  app.innerHTML = `<div class="ani">${back}<div class="an-head"><h1>Storage Supabase</h1><button type="button" class="btn" id="stAdd">+ Tambah</button></div>
    <p class="hint">Tempat menyimpan video di akun Supabase lain (server “Supabase” di pemutar). Jalankan anime-storage-akunN.sql di tiap akun dulu, lalu isi Project URL dan publishable key dari Project Settings > API. Key hanya terlihat oleh Owner; penonton hanya menerima link file publik.</p>
    <div id="stFormBox"></div>
    ${list.length ? `<div class="an-ol" id="stL">${list.map(p => `<div class="an-or" data-id="${p.id}"><span><b>${esc(p.label)}</b><small>${esc(p.url.replace('https://', ''))} · ${esc(p.bucket)} · ${esc(mask(p.kunci))}</small></span><span class="row"><button type="button" class="mini" data-a="file">File</button><button type="button" class="mini" data-a="ubah">Ubah</button><button type="button" class="mini danger" data-a="hapus">Hapus</button></span></div>`).join('')}</div>` : '<p class="note">Belum ada storage. Tekan “+ Tambah”.</p>'}
    <div id="stFiles"></div></div>`;
  const box = $('#stFormBox');
  const read = id => ({ id: id || null, label: anVal('stN'), url: anVal('stU').trim().replace(/\/+$/, ''), kunci: anVal('stK').trim(), bucket: anVal('stB').trim().toLowerCase() || 'anime' });
  const open = p => {
    box.innerHTML = form(p); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#stX').onclick = () => { box.innerHTML = ''; };
    $('#stT').onclick = async () => {
      const q = read(p.id); $('#stE').textContent = 'Menguji…';
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(q.url) || q.kunci.length < 20) { $('#stE').textContent = AN_ERR.data_tidak_valid; return; }
      try { const f = await anStFiles(q); $('#stE').textContent = `Terhubung. ${f.length} file di bucket “${q.bucket}”.`; }
      catch (e) { $('#stE').textContent = 'Gagal: ' + e.message + ' (bucket belum dibuat / SQL akun belum dijalankan?)'; }
    };
    $('#stF').onsubmit = async e => {
      e.preventDefault();
      const res = await anCall('anime_storage_simpan', { p_data: read(p.id) });
      if (res.error) { $('#stE').textContent = anErrTxt(res); return; }
      anToast('Tersimpan'); anOwnerStorage();
    };
  };
  $('#stAdd').onclick = () => open({});
  const lst = $('#stL');
  if (lst) lst.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const p = list.find(x => x.id === +b.closest('.an-or').dataset.id); if (!p) return;
    if (b.dataset.a === 'ubah') return open(p);
    if (b.dataset.a === 'hapus') {
      if (!(await konfirm('Hapus storage “' + p.label + '” dari daftar? File di Supabase tidak ikut terhapus, tapi link yang sudah dipakai di episode tetap jalan.'))) return;
      const x = await anCall('anime_storage_hapus', { p_id: p.id }); if (x.error) return anToast(anErrTxt(x)); anToast('Dihapus'); return anOwnerStorage();
    }
    anStFilesView(p);
  };
}
async function anStFilesView(p) {
  const box = $('#stFiles'); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  box.innerHTML = `<h2 class="an-h2">File di ${esc(p.label)}</h2>
    <div class="notice an-form"><label class="fld">Unggah video (mp4 / webm)<input type="file" id="stUf" accept="video/mp4,video/webm"></label>
      <progress id="stPg" max="100" value="0" hidden></progress><p class="err" id="stUe" role="alert"></p>
      <div class="row"><button type="button" class="btn" id="stUb">Unggah</button></div>
      <p class="hint">Batas ukuran mengikuti paket akun Supabase tadi. File besar: unggah lewat Dashboard > Storage, lalu muncul di daftar ini.</p></div>
    <div id="stFl"><p class="note">Memuat…</p></div>`;
  const load = async () => {
    const fl = $('#stFl');
    try {
      const f = await anStFiles(p);
      fl.innerHTML = f.length ? `<div class="an-ol">${f.map(o => `<div class="an-or" data-n="${esc(o.name)}"><span><b>${esc(o.name)}</b><small>${o.metadata && o.metadata.size ? anSize(o.metadata.size) : ''}</small></span><span class="row"><button type="button" class="mini" data-f="salin">Salin link</button><button type="button" class="mini danger" data-f="hapus">Hapus</button></span></div>`).join('')}</div>` : '<p class="note">Bucket masih kosong.</p>';
    } catch (e) { fl.innerHTML = `<p class="err">Gagal membaca file: ${esc(e.message)}</p>`; }
  };
  $('#stFl').onclick = async e => {
    const b = e.target.closest('[data-f]'); if (!b) return; const n = b.closest('.an-or').dataset.n;
    if (b.dataset.f === 'salin') return anCopy(anStPub(p, n));
    if (!(await konfirm('Hapus file ini dari Supabase? Episode yang memakainya jadi tidak bisa diputar.'))) return;
    try { await anStDel(p, n); anToast('File dihapus'); load(); } catch (x) { anToast('Gagal: ' + x.message); }
  };
  $('#stUb').onclick = async () => {
    const f = $('#stUf').files[0], er = $('#stUe'); er.textContent = '';
    if (!f) { er.textContent = 'Pilih file dulu.'; return; }
    if (!anStOk(f)) { er.textContent = 'Hanya file .mp4 atau .webm.'; return; }
    const pg = $('#stPg'); pg.hidden = false; pg.value = 0; $('#stUb').disabled = true;
    try { await anStUp(p, f, anStName(f), v => { pg.value = v; }); anToast('Terunggah'); $('#stUf').value = ''; load(); }
    catch (x) { er.textContent = 'Gagal: ' + x.message; }
    pg.hidden = true; $('#stUb').disabled = false;
  };
  load();
}

/* pemilih file Supabase di form episode */
function anPickerHtml(list) {
  if (!list.length) return `<section class="notice"><h2>Ambil dari Supabase</h2><p class="hint">Belum ada storage Supabase. Tambahkan dulu di <a href="#anime/owner/storage">Storage Supabase</a>.</p></section>`;
  return `<form class="notice an-form" id="spF" onsubmit="return false"><h2>Ambil dari Supabase</h2>
    <label class="fld">Storage<select id="spP">${list.map(p => `<option value="${p.id}">${esc(p.label)}</option>`).join('')}</select></label>
    <label class="fld">File<select id="spL"><option>Memuat…</option></select></label>
    <label class="fld">Masukkan ke resolusi<select id="spR">${AN_RES.map(q => `<option value="${q}"${q === 720 ? ' selected' : ''}>${q}p</option>`).join('')}</select></label>
    <div class="row"><button type="button" class="btn ghost" id="spUse">Pakai file ini</button></div>
    <label class="fld">Atau unggah file baru<input type="file" id="spUf" accept="video/mp4,video/webm"></label>
    <progress id="spPg" max="100" value="0" hidden></progress><p class="err" id="spE" role="alert"></p>
    <div class="row"><button type="button" class="btn" id="spUb">Unggah &amp; pakai</button></div>
    <p class="hint">Link masuk ke kolom resolusi di form episode di atas; tekan “Simpan episode” untuk menyimpannya.</p></form>`;
}
function anPickerInit(list) {
  if (!list.length) return;
  const cur = () => list.find(x => x.id === +$('#spP').value);
  const put = url => {
    const t = $('#ef' + $('#spR').value); t.value = (t.value.trim() ? t.value.trim() + '\n' : '') + url;
    anToast('Link masuk ke ' + $('#spR').value + 'p'); $('#anEf').scrollIntoView({ behavior: 'smooth' });
  };
  const load = async () => {
    const sel = $('#spL'); sel.innerHTML = '<option>Memuat…</option>';
    try {
      const f = await anStFiles(cur());
      sel.innerHTML = f.length ? f.map(o => `<option value="${esc(o.name)}">${esc(o.name)}${o.metadata && o.metadata.size ? ' (' + anSize(o.metadata.size) + ')' : ''}</option>`).join('') : '<option value="">(bucket kosong)</option>';
    } catch (e) { sel.innerHTML = '<option value="">(gagal memuat)</option>'; $('#spE').textContent = 'Gagal membaca file: ' + e.message; }
  };
  $('#spP').onchange = () => { $('#spE').textContent = ''; load(); };
  $('#spUse').onclick = () => { const n = $('#spL').value; if (!n) { $('#spE').textContent = 'Tidak ada file dipilih.'; return; } put(anStPub(cur(), n)); };
  $('#spUb').onclick = async () => {
    const f = $('#spUf').files[0], er = $('#spE'); er.textContent = '';
    if (!f) { er.textContent = 'Pilih file dulu.'; return; }
    if (!anStOk(f)) { er.textContent = 'Hanya file .mp4 atau .webm.'; return; }
    const p = cur(), name = anStName(f), pg = $('#spPg'); pg.hidden = false; pg.value = 0; $('#spUb').disabled = true;
    try { await anStUp(p, f, name, v => { pg.value = v; }); $('#spUf').value = ''; put(anStPub(p, name)); load(); }
    catch (x) { er.textContent = 'Gagal: ' + x.message; }
    pg.hidden = true; $('#spUb').disabled = false;
  };
  load();
}
