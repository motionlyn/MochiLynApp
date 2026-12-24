/* REELS ANIMELYN (v90): video pendek ala TikTok di tab bawah AnimeLynn (tengah). Akun/profil/level/pengikut = sama dengan AnimeLynn.
   Alamat: #anime/reels dan #anime/reels/<id> (buka reel tertentu).
   Upload (v116): video maks 2 menit & 20 MB (lebih besar dikompres otomatis di browser) -> Edge Function reels-upload -> CDN Yonz (cdn.yonz.cloud). Bisa dari perangkat ATAU via link (semua akun). SQL: reels-setup.sql, reels-v3-setup.sql.
   Memakai dari animelyn.js / anprofil.js / app.js: $, app, esc, cfg, anCall, anErrTxt, anToast, anLogged, anLogin, anArr, anAgo, anUName, anLvlTag, AN_IC,
   nameHtml, avaHtml, loadPps, isOwner, getToken, tokenNow, chat. */
'use strict';

const RL_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/reels-upload';
const RL_MAX_DUR = 120, RL_MAX_BYTES = 20 * 1024 * 1024;
const RL_ERR = {
  belum_aktif: 'Reels belum aktif. Jalankan reels-setup.sql di Supabase (setelah SQL AnimeLynn).',
  batas_harian: 'Batas upload tercapai (maks 20 video per 24 jam).',
  link_tidak_valid: 'Link video tidak valid.', durasi_tidak_valid: 'Durasi video tidak valid (maks 2 menit).', ukuran_tidak_valid: 'Ukuran video tidak valid (maks 20 MB).',
  tidak_ada: 'Reels sudah tidak ada.', terlalu_cepat: 'Terlalu cepat. Tunggu sebentar.', pesan_tidak_valid: 'Komentar kosong atau terlalu panjang (maks 300 huruf).',
  file_terlalu_besar: 'File lebih dari 20 MB.', bukan_video: 'File harus berupa video.', file_kosong: 'File video kosong.',
  yonz_gagal: 'CDN Yonz menolak video / sedang gangguan. Coba lagi beberapa saat.', yonz_url: 'CDN Yonz berhasil menerima, tapi alamat file tidak terbaca dari balasannya.',
  link_kosong: 'Isi link videonya dulu.', link_gagal: 'Link tidak bisa diambil server. Pastikan link publik dan langsung ke file video.', link_tidak_aman: 'Link ini tidak diizinkan.', link_bukan_video: 'Link itu bukan file video (mp4 / webm / mov). Pakai link langsung ke file, bukan halaman web.',
  penyimpanan_kosong: 'Mode "Server sendiri" dipilih tapi alamat / kunci server belum diisi. Owner: isi di tombol ⚙ Reels.',
  penyimpanan_gagal: 'Server penyimpanan sendiri menolak / tidak bisa dihubungi. Owner: cek tombol ⚙ Reels (Tes server) atau ganti mode ke CDN Yonz.',
  bukan_owner: 'Khusus Owner. Login Owner dulu.', url_tidak_valid: 'Alamat server harus diawali https:// (domain / Cloudflare Tunnel).', userhash_tidak_valid: 'Userhash tidak valid (huruf & angka saja).', kunci_tidak_valid: 'Kunci server minimal 8 karakter tanpa spasi.', mode_tidak_valid: 'Mode tidak valid.',
  database_gagal: 'Database bermasalah. Coba lagi.', server_gagal: 'Fungsi reels-upload bermasalah.'
};
const rlErr = r => r && r.error === 'belum_aktif' ? RL_ERR.belum_aktif : (r && RL_ERR[r.error]) ? RL_ERR[r.error] + (r.detail ? ' (' + r.detail + ')' : '') : anErrTxt(r);
const rlLs = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const rlLsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } };
const rlSvg = (d, extra) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra || 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}><path d="${d}"/></svg>`;
const RL_D = {
  share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13',
  more: 'M5 12h.01M12 12h.01M19 12h.01', plus: 'M12 5v14M5 12h14', back: 'M15 5l-7 7 7 7', play: 'M8 5v14l11-7z', x: 'M6 6l12 12M18 6L6 18'
};
const rlNum = n => { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' jt' : n >= 1e4 ? (n / 1e3).toFixed(1).replace('.0', '') + ' rb' : n.toLocaleString('id-ID'); };

let rl = null;   // status feed aktif

function rlStop() {
  if (!rl) return;
  const s = rl; rl = null;
  { const m = document.getElementById('rlRef'); if (m) m.remove(); }
  try { if (s.io) s.io.disconnect(); } catch (e) { /* abaikan */ }
  document.removeEventListener('keydown', s.keys); document.removeEventListener('visibilitychange', s.vis);
  clearTimeout(s.tapT); clearTimeout(s.tmSet);
  try { if (s.ro) s.ro.disconnect(); } catch (e) { /* abaikan */ }
  if (s.up && s.up.ctl) s.up.ctl.abort();
  s.root && s.root.querySelectorAll('video').forEach(v => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* abaikan */ } });
  document.body.classList.remove('an-reels');
}
window.addEventListener('hashchange', () => { if (!/^#anime\/reels(\/|$)/.test(location.hash)) rlStop(); });

/* ---------- Gambar loading / sampul video (v319) ----------
   Owner memasang gambar lewat Panel Owner Reels (diunggah ke CDN Zass, link disimpan di tabel site_setting kunci "reels_poster").
   Tanpa gambar, dipakai gambar transparan 1 px supaya WebView/browser tidak menampilkan ikon putar bawaan yang besar dan jelek. */
const RL_POSTER_OK = /^https:\/\/([a-z0-9-]+\.)*zass\.in\/[A-Za-z0-9._~%/?=&-]+$/;
const RL_POSTER_KOSONG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
let rlPosterUrl = (() => { try { const v = localStorage.getItem('rl_poster'); return v && RL_POSTER_OK.test(v) ? v : ''; } catch (e) { return ''; } })();
const rlPosterSrc = () => rlPosterUrl || RL_POSTER_KOSONG;
function rlPosterTerap() {
  document.querySelectorAll('.rlroot video.rl-v').forEach(v => { if (v.getAttribute('poster') !== rlPosterSrc()) v.setAttribute('poster', rlPosterSrc()); });
  const ld = document.getElementById('rlLoad'); if (ld) ld.style.backgroundImage = rlPosterUrl ? `url("${rlPosterUrl}")` : '';
}
async function rlPosterMuat() {
  try {
    const r = await api('/rest/v1/site_setting?k=eq.reels_poster&select=v');
    const v = r && r[0] && RL_POSTER_OK.test(r[0].v || '') ? r[0].v : '';
    if (v !== rlPosterUrl) { rlPosterUrl = v; try { v ? localStorage.setItem('rl_poster', v) : localStorage.removeItem('rl_poster'); } catch (e) { /* abaikan */ } rlPosterTerap(); }
  } catch (e) { /* tabel belum ada: tanpa gambar */ }
}

/* ---------- Halaman ---------- */
async function rlView(h) {
  rlStop(); rlPosterMuat();
  const m = h.match(/^#anime\/reels(?:\/(\d+))?$/), startId = m && m[1] ? +m[1] : 0;
  document.title = 'Reels – AnimeLynn'; document.body.classList.add('an-reels');
  const mode = rlLs('rl_mode', 'untukmu') === 'ikut' && anLogged() && !startId ? 'ikut' : 'untukmu';
  app.innerHTML = `<div class="rlroot" id="rl">
    <div class="rl-top"><a class="rl-ib" href="#anime" aria-label="Kembali ke AnimeLynn">${rlSvg(RL_D.back)}</a>
      <div class="rl-tabs"><button type="button" data-m="ikut">Mengikuti</button><button type="button" data-m="untukmu">Untuk Anda</button></div>
      <span class="rl-tr">${isOwner() ? '<button type="button" class="rl-ib" id="rlCfg" aria-label="Panel Owner Reels" title="Panel Owner Reels">⚙</button>' : ''}<button type="button" class="rl-ib" id="rlSnd" aria-label="Suara"></button><button type="button" class="rl-ib rl-plus" id="rlUp" aria-label="Upload reels">${rlSvg(RL_D.plus)}</button></span></div>
    <div class="rl-feed" id="rlFeed" tabindex="-1"></div>
    <div class="rl-load" id="rlLoad" role="status"><div class="rl-ldr"><i></i><i></i><i></i></div><small>Memuat reels…</small></div>
    <div class="rl-sh" id="rlSh" hidden><div class="rl-sh-b"><div class="rl-sh-h"><b id="rlShT">Komentar</b><button type="button" class="rl-ib" id="rlShX" aria-label="Tutup">${rlSvg(RL_D.x)}</button></div><div class="rl-kl" id="rlKl"></div>
      <form class="rl-kf" id="rlKf" autocomplete="off"><input id="rlKi" maxlength="300" placeholder="Tambahkan komentar…" aria-label="Komentar"><button class="btn">Kirim</button></form></div></div>
    <div class="rl-sh" id="rlUs" hidden></div></div>`;
  const root = $('#rl');
  if (!document.getElementById('rlRef')) { const m = document.createElement('meta'); m.id = 'rlRef'; m.name = 'referrer'; m.content = 'no-referrer'; document.head.appendChild(m); }
  rl = { root, feed: $('#rlFeed'), mode, seed: Math.floor(Math.random() * 1e6), offset: 0, list: [], ids: new Set(), end: false, busy: false, idx: -1,
    mute: rlLs('rl_mute', '0') === '1', forced: false, viewed: new Set(), seen: rlSeenLoad(), ready: false, tapT: 0, lastTap: 0, up: null, kom: 0, startId, err: '' };
  const S = rl;
  const paintSnd = () => { $('#rlSnd').innerHTML = S.mute ? anIc('mute') : anIc('vol'); };
  const paintTabs = () => root.querySelectorAll('.rl-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.m === S.mode)));
  paintSnd(); paintTabs();
  $('#rlSnd').onclick = () => { S.mute = !S.mute; S.forced = false; rlLsSet('rl_mute', S.mute ? '1' : '0'); paintSnd(); const v = rlVid(S.idx); if (v) v.muted = S.mute; };
  root.querySelector('.rl-tabs').onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b || b.dataset.m === S.mode) return;
    if (b.dataset.m === 'ikut' && !anLogged()) return anLogin();
    S.mode = b.dataset.m; rlLsSet('rl_mode', S.mode); paintTabs(); rlReset();
  };
  $('#rlUp').onclick = () => rlUploadOpen();
  { const cg = $('#rlCfg'); if (cg) cg.onclick = () => rlCfgOpen(); }
  $('#rlShX').onclick = () => { $('#rlSh').hidden = true; };
  $('#rlSh').onclick = e => { if (e.target.id === 'rlSh') $('#rlSh').hidden = true; };
  S.keys = e => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); rlGo(S.idx + 1); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); rlGo(S.idx - 1); }
    else if (e.key === ' ') { e.preventDefault(); rlToggle(S.idx); }
    else if (e.key === 'm') $('#rlSnd').click();
    else if (e.key === 'l') rlLike(S.idx);
  };
  S.vis = () => { const v = rlVid(S.idx); if (!v) return; if (document.hidden) v.pause(); else if (!S.paused) v.play().catch(() => {}); };
  document.addEventListener('keydown', S.keys); document.addEventListener('visibilitychange', S.vis);
  S.io = new IntersectionObserver(es => { for (const en of es) if (en.isIntersecting && en.intersectionRatio >= 0.6 && en.target.offsetHeight) rlActive(+en.target.dataset.i); }, { root: S.feed, threshold: [0.6] });
  /* v127: feed selalu "mendarat" di satu reel, dan suara/pemutaran selalu mengikuti reel yang paling terlihat.
     Sebelumnya, kalau feed berhenti di tengah (antara 2 reel, mis. 52% / 48%), reel aktif tetap yang lama (ambang 60%),
     jadi suara dari video bawah sementara yang tampak video atas. Sekarang: setelah scroll diam, dirapikan ke reel terdekat.
     Juga: saat reels baru dibuka tinggi feed sempat 0 sehingga semua reel dianggap terlihat dan reel TERAKHIR jadi aktif (suara dari video bawah); itu diluruskan. */
  S.settle = () => {
    clearTimeout(S.tmSet);
    if (rl !== S || S.touching || !S.list.length) return;
    let best = null, bd = 1e9;
    for (const el of S.feed.children) {
      if (!el.classList || !el.classList.contains('rl-it') || el.classList.contains('gone') || !el.offsetHeight) continue;
      const d = Math.abs(el.offsetTop - S.feed.scrollTop); if (d < bd) { bd = d; best = el; }
    }
    if (!best) return;
    if (bd > 2) S.feed.scrollTop = best.offsetTop;
    rlActive(+best.dataset.i);
  };
  const later = ms => { clearTimeout(S.tmSet); S.tmSet = setTimeout(S.settle, ms); };
  S.feed.addEventListener('scroll', () => later(160), { passive: true });
  S.feed.addEventListener('scrollend', () => later(40), { passive: true });
  S.feed.addEventListener('touchstart', () => { S.touching = true; clearTimeout(S.tmSet); }, { passive: true });
  S.feed.addEventListener('touchend', () => { S.touching = false; later(350); }, { passive: true });
  S.feed.addEventListener('touchcancel', () => { S.touching = false; later(350); }, { passive: true });
  if (window.ResizeObserver) {            // layout pertama selesai / tinggi layar berubah (bilah browser, rotasi)
    let lastH = 0;
    S.ro = new ResizeObserver(() => {
      const h = S.feed.clientHeight;
      if (!h) { lastH = 0; return; }
      if (!lastH) {                       // feed baru punya tinggi: reel yang sempat dianggap aktif saat tinggi 0 diluruskan ke reel pertama
        lastH = h;
        if (S.list.length && S.feed.querySelector('.rl-it')) { S.feed.scrollTop = 0; rlActive(0, true); }
        return;
      }
      if (h !== lastH && S.idx >= 0) { const el = S.feed.querySelector(`.rl-it[data-i="${S.idx}"]`); if (el && el.offsetHeight) S.feed.scrollTop = el.offsetTop; }
      lastH = h;
    });
    S.ro.observe(S.feed);
  }
  S.feed.addEventListener('click', rlClick);
  await rlReset(true);
}
const rlVid = i => rl && rl.feed.querySelector(`.rl-it[data-i="${i}"] video`);

/* ---------- Tidak pernah muncul dua kali (v143) ----------
   Reels yang sudah tampil dicatat per akun di perangkat (rl_seen_<uid>, maks 5000). Daftar "Untuk Anda" melewati yang sudah dicatat.
   Kalau semua sudah pernah ditonton, catatan dikosongkan dan urutan acak baru dimulai. */
const RL_SEEN = 'rl_seen_';
function rlSeenLoad() { try { return new Set(JSON.parse(localStorage.getItem(RL_SEEN + myUid()) || '[]')); } catch (e) { return new Set(); } }
function rlSeenSave(S) { try { let a = [...S.seen]; if (a.length > 5000) a = a.slice(-5000); localStorage.setItem(RL_SEEN + myUid(), JSON.stringify(a)); } catch (e) { /* abaikan */ } }
function rlSeenMark(x) {
  const S = rl; if (!S || !x || S.mode !== 'untukmu' || S.seen.has(x.id)) return;
  S.seen.add(x.id); clearTimeout(S._sv); S._sv = setTimeout(() => rlSeenSave(S), 800);
}
/* Layar loading: tampil sampai video pertama siap diputar (atau gagal / kosong / lewat 8 detik). */
function rlLoadShow() {
  const S = rl; if (!S) return; S.ready = false;
  if (!document.getElementById('rlLoad')) S.root.insertAdjacentHTML('beforeend', '<div class="rl-load" id="rlLoad" role="status"><div class="rl-ldr"><i></i><i></i><i></i></div><small>Memuat reels…</small></div>');
  rlPosterTerap();
  clearTimeout(S._lt); S._lt = setTimeout(() => { if (rl === S) rlReady(); }, 8000);
}
function rlReady() {
  const S = rl; if (S) S.ready = true;
  const l = document.getElementById('rlLoad'); if (!l) return;
  l.classList.add('off'); setTimeout(() => { if (l.isConnected) l.remove(); }, 380);
}

/* ---------- Percepat pemuatan (v142) ----------
   1) Daftar reels halaman pertama disiapkan di latar belakang (prefetch) pada kunjungan sebelumnya -> buka Reels langsung tampil, tanpa "Memuat…".
   2) preconnect ke server video sebelum video diminta.
   3) Video berikutnya dimuat penuh lebih awal (preload=auto), video sesudahnya metadata saja. */
const rlLazy = () => rlLs('lazy', '0') === '1';   // Lazy Load (menu ☰ > Tema)
const RL_CK = 'rl_c1_', RL_TTL = 30 * 60000, RL_FIRST = 6;
const rlCacheGet = () => { try { const j = JSON.parse(localStorage.getItem(RL_CK + myUid()) || 'null'); if (j && Date.now() - j.t < RL_TTL && Array.isArray(j.list) && j.list.length) return j; } catch (e) { /* abaikan */ } return null; };
const rlCachePut = c => { try { localStorage.setItem(RL_CK + myUid(), JSON.stringify(c)); } catch (e) { /* abaikan */ } };
const rlCacheDel = () => { try { localStorage.removeItem(RL_CK + myUid()); } catch (e) { /* abaikan */ } };
function rlWarm(list) {
  try {
    (list || []).slice(0, 3).forEach(x => {
      const h = rlHost(x.url); if (!h || h === '?' || document.querySelector(`link[data-rlpc="${h}"]`)) return;
      const l = document.createElement('link'); l.rel = 'preconnect'; l.href = 'https://' + h; l.dataset.rlpc = h; document.head.appendChild(l);
    });
  } catch (e) { /* abaikan */ }
}
function rlPrefetch() {
  const S = rl; if (!S || S.mode !== 'untukmu' || rlLazy()) return;
  setTimeout(async () => {
    if (rl !== S) return;
    try {
      const seed = Math.floor(Math.random() * 1e6);
      const r = await anCall('reels_feed', { p_mode: 'untukmu', p_seed: seed, p_offset: 0, p_limit: RL_FIRST }, true);
      if (r && !r.error) { const l = anArr(r.list); if (l.length) { rlCachePut({ t: Date.now(), seed, list: l, end: l.length < RL_FIRST }); rlWarm(l); } }
    } catch (e) { /* abaikan */ }
  }, 2500);
}

async function rlReset() {
  const S = rl; if (!S) return;
  rlLoadShow(); S.gen = (S.gen || 0) + 1; S.busy = false; S.io.disconnect(); S.feed.innerHTML = ''; S.list = []; S.ids = new Set(); S.offset = 0; S.end = false; S.idx = -1; S.err = '';
  const first = S.startId;
  if (first) {
    const r = await anCall('reels_feed', { p_mode: 'satu', p_id: first, p_limit: 1 }, true);
    if (rl !== S) return;
    if (r.error) { S.err = rlErr(r); }
    else for (const x of anArr(r.list)) rlAdd(x);
    S.startId = 0;
  }
  if (!first && S.mode === 'untukmu') {
    const c = rlCacheGet(), cl = c ? c.list.filter(x => !S.seen.has(x.id)) : [];
    if (c && cl.length) {
      rlCacheDel(); S.seed = c.seed; cl.forEach(rlAdd); S.offset = c.list.length; S.end = !!c.end;
      rlWarm(cl); S.feed.innerHTML = ''; rlPaint(0); if (!S.list.length) rlEmpty();
      rlPrefetch(); return;
    }
  }
  await rlMore(true);
  rlPrefetch();
}
function rlAdd(x) { if (!x || rl.ids.has(x.id)) return; rl.ids.add(x.id); rl.list.push(x); }

async function rlMore(initial) {
  const S = rl; if (!S || S.busy || (S.end && S.mode !== 'untukmu')) return;
  const gen = S.gen; S.busy = true;
  const filt = S.mode === 'untukmu', want = initial ? RL_FIRST : 8, got = [], gid = new Set();
  let err = null, recycled = false;
  for (let guard = 0; guard < 8 && got.length < want; guard++) {
    if (S.end) {
      if (!filt || recycled) break;
      // semua reels sudah pernah ditonton: mulai putaran acak baru (yang sedang tampil tidak diulang langsung)
      recycled = true; S.seen = new Set(); S.ids = new Set(); S.seed = Math.floor(Math.random() * 1e6); S.offset = 0; S.end = false;
      const cur = S.list[S.idx]; if (cur) { S.seen.add(cur.id); S.ids.add(cur.id); }
      rlSeenSave(S);
    }
    const lim = filt && S.seen.size ? 24 : want;
    const r = await anCall('reels_feed', { p_mode: S.mode, p_seed: S.seed, p_offset: S.offset, p_limit: lim }, true);
    if (rl !== S || gen !== S.gen) return;
    if (r.error) { err = r; break; }
    const l = anArr(r.list); S.offset += l.length; if (l.length < lim) S.end = true;
    for (const x of l) { if (!x || S.ids.has(x.id) || gid.has(x.id) || (filt && S.seen.has(x.id))) continue; gid.add(x.id); got.push(x); }
    if (!l.length) S.end = true;
  }
  S.busy = false;
  if (err && !got.length) { S.err = S.err || rlErr(err); S.end = true; }
  const before = S.list.length; got.forEach(rlAdd);
  if (initial) { rlWarm(got); S.feed.innerHTML = ''; rlPaint(0); if (!S.list.length) rlEmpty(); }
  else { if (S.list.length > before) rlPaint(before); else if (!S.list.length) rlEmpty(); }
}
function rlEmpty() {
  const S = rl; if (!S) return;
  rlReady();
  const login = S.mode === 'ikut' && !anLogged();
  S.feed.innerHTML = `<div class="rl-msg"><p>${esc(S.err || (login ? 'Masuk dulu untuk melihat reels dari akun yang kamu ikuti.' : S.mode === 'ikut' ? 'Belum ada reels dari akun yang kamu ikuti.' : 'Belum ada reels. Jadilah yang pertama upload!'))}</p>${login ? '<button type="button" class="btn" id="rlLg">Masuk</button>' : S.err ? '' : '<button type="button" class="btn" id="rlUp2">+ Upload reels</button>'}</div>`;
  const a = $('#rlLg'); if (a) a.onclick = anLogin; const b = $('#rlUp2'); if (b) b.onclick = () => rlUploadOpen();
}

/* ---------- Item ---------- */
function rlItemHtml(x, i) {
  const u = x.u || { uid: -1, username: '?' }, nama = anUName(u), mine = x.mine || isOwner();
  return `<section class="rl-it" data-i="${i}" data-id="${x.id}" data-uid="${u.uid}">
    <video class="rl-v" playsinline loop preload="none" disablepictureinpicture poster="${rlPosterSrc()}"></video>
    <div class="rl-pp">${rlSvg(RL_D.play, 'fill="currentColor"')}</div><div class="rl-spin"></div>
    <div class="rl-rail">
      <div class="rl-av"><a href="#anime/u/${u.uid}" aria-label="Profil ${esc(nama)}">${avaHtml(u.uid, nama)}</a>${x.mine || u.saya_ikuti || u.uid < 0 ? '' : `<button type="button" class="rl-fol" data-a="fol" aria-label="Ikuti">${rlSvg(RL_D.plus)}</button>`}</div>
      <button type="button" class="rl-act${x.liked ? ' on' : ''}" data-a="like" aria-label="Suka">${anIc('heart', x.liked)}<small>${rlNum(x.likes)}</small></button>
      <button type="button" class="rl-act" data-a="kom" aria-label="Komentar">${anIc('chat')}<small>${rlNum(x.komen)}</small></button>
      <button type="button" class="rl-act" data-a="share" aria-label="Bagikan">${rlSvg(RL_D.share)}<small>Bagikan</small></button>
      ${mine ? `<button type="button" class="rl-act" data-a="del" aria-label="Hapus">${rlSvg(RL_D.more)}<small>Hapus</small></button>` : ''}
    </div>
    <div class="rl-info"><a class="rl-nm" href="#anime/u/${u.uid}">@${nameHtml(nama, u.role)}</a>${anLvlTag(u)}
      ${x.caption ? `<p class="rl-cap">${esc(x.caption)}</p>` : ''}<small class="rl-meta">${rlNum(x.views)} tayangan · ${anAgo(x.created_at)}</small></div>
    <div class="rl-pg"><i></i></div></section>`;
}
function rlPaint(from) {
  const S = rl; if (!S) return;
  const html = S.list.slice(from).map((x, k) => rlItemHtml(x, from + k)).join('');
  S.feed.insertAdjacentHTML('beforeend', html);
  S.list.slice(from).forEach((x, k) => { const el = S.feed.querySelector(`.rl-it[data-i="${from + k}"]`); if (!el) return; S.io.observe(el); rlWire(el); });
  loadPps(S.list.slice(from).map(x => ({ uid: x.u ? x.u.uid : -1, pv: x.u ? x.u.pv : 0 })));
  if (from === 0) { S.feed.scrollTop = 0; rlActive(0, true); }
}
function rlWire(el) {
  const v = el.querySelector('video'), bar = el.querySelector('.rl-pg i');
  v.addEventListener('loadeddata', () => {
    const S = rl; if (!S) return;
    if (+el.dataset.i === S.idx) { if (!S.ready) rlReady(); }
    else if (v.paused && v.currentTime < 0.05) { try { v.currentTime = 0.05; } catch (e) { /* abaikan */ } }   // gambar pertama sudah dirender: saat digeser langsung tampil
  });
  v.addEventListener('loadedmetadata', () => { if (v.videoWidth && v.videoHeight / v.videoWidth < 1.2) v.classList.add('land'); });
  v.addEventListener('timeupdate', () => {
    if (v.duration) bar.style.width = (v.currentTime / v.duration * 100) + '%';
    const id = +el.dataset.id;
    if (rl && v.currentTime > 2 && !rl.viewed.has(id)) { rl.viewed.add(id); anCall('reels_lihat', { p_id: id }); }
  });
  v.addEventListener('waiting', () => el.classList.add('wait')); v.addEventListener('playing', () => el.classList.remove('wait'));
  v.addEventListener('canplay', () => el.classList.remove('wait'));
  v.addEventListener('error', () => rlFail(el, v));
  v.addEventListener('loadeddata', () => { el._try = 0; });
}

/* ---------- Pemulihan video gagal (v129) ----------
   Urutan: (1) coba muat ulang biasa, (2) unduh jadi Blob dan paksa MIME video (menolong server CDN yang salah Content-Type / tanpa Range),
   (3) tampilkan penyebab + tombol Coba lagi / Buka link / Lewati. Lewati otomatis setelah 4 detik kalau masih di video itu. */
const RL_KODE = { 1: 'dibatalkan', 2: 'jaringan terputus atau alamat diblokir', 3: 'file rusak / tidak bisa didekode', 4: 'format atau alamat tidak didukung' };
function rlHost(u) { try { return new URL(u).hostname; } catch (e) { return '?'; } }
function rlSniff(buf, ct) {
  const a = new Uint8Array(buf);
  if (a.length > 11 && a[4] === 0x66 && a[5] === 0x74 && a[6] === 0x79 && a[7] === 0x70) return (a[8] === 0x71 && a[9] === 0x74) ? 'video/quicktime' : 'video/mp4';   // ....ftyp
  if (a.length > 3 && a[0] === 0x1A && a[1] === 0x45 && a[2] === 0xDF && a[3] === 0xA3) return 'video/webm';
  return /^video\//.test(ct || '') ? ct : 'video/mp4';
}
async function rlBlob(el, v, x) {
  try {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 45000);
    const r = await fetch(x.url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: ctl.signal }); clearTimeout(tm);
    if (!r.ok) return false;
    const b = await r.blob(); if (!b.size || b.size > 60 * 1048576) return false;
    const mime = rlSniff(await b.slice(0, 16).arrayBuffer(), r.headers.get('content-type'));
    if (!rl || !el.isConnected || !v.getAttribute('src')) return true;
    if (v.dataset.blob) URL.revokeObjectURL(v.dataset.blob);
    v.dataset.blob = URL.createObjectURL(new Blob([b], { type: mime }));
    v.src = v.dataset.blob; v.load();
    if (+el.dataset.i === rl.idx) { v.muted = rl.mute || rl.forced; v.play().catch(() => {}); }
    return true;
  } catch (e) { return false; }
}
function rlBad(el, v, x, code) {
  if (rl && +el.dataset.i === rl.idx) rlReady();
  el.classList.remove('wait'); el.classList.add('bad');
  const host = rlHost(x.url), lama = /catbox\.moe$/i.test(host);
  let box = el.querySelector('.rl-bad'); if (box) box.remove();
  box = document.createElement('div'); box.className = 'rl-bad';
  box.innerHTML = `<strong>Video tidak bisa dimuat</strong><small>${lama ? 'Video lama di Catbox: server Catbox sering diblokir provider internet atau file-nya sudah dihapus.' : esc(RL_KODE[code] || 'penyebab tidak diketahui')}<br>sumber: ${esc(host)}${code ? ' · kode ' + code : ''}</small>`
    + `<div><button type="button" data-a="retry">Coba lagi</button><button type="button" data-a="open">Buka link</button><button type="button" data-a="skip">Lewati</button></div>`;
  el.appendChild(box);
  const i = +el.dataset.i;
  clearTimeout(el._skip);
  el._skip = setTimeout(() => { if (rl && el.isConnected && el.classList.contains('bad') && rl.idx === i && i < rl.list.length - 1) rlGo(i + 1); }, 4000);
}
function rlFail(el, v) {
  const S = rl; if (!S || !v.getAttribute('src') || !el.isConnected) return;
  const x = S.list[+el.dataset.i]; if (!x) return;
  const code = v.error ? v.error.code : 0, n = el._try = (el._try || 0) + 1;
  el.classList.remove('wait');
  const aktif = () => rl && el.isConnected && v.getAttribute('src') && !el.classList.contains('bad');
  if (n === 1) { setTimeout(() => { if (!aktif()) return; el.classList.add('wait'); v.load(); if (+el.dataset.i === rl.idx) v.play().catch(() => {}); }, 700); return; }
  if (n === 2 && !v.dataset.blob) { el.classList.add('wait'); rlBlob(el, v, x).then(ok => { if (!ok && aktif()) rlBad(el, v, x, code); }); return; }
  rlBad(el, v, x, code);
}
function rlRetry(el) {
  const S = rl; if (!S) return; const i = +el.dataset.i, v = el.querySelector('video');
  clearTimeout(el._skip); el._try = 0; el.classList.remove('bad'); const b = el.querySelector('.rl-bad'); if (b) b.remove();
  if (v.dataset.blob) { URL.revokeObjectURL(v.dataset.blob); delete v.dataset.blob; }
  v.removeAttribute('src'); v.load(); rlLoad(i, i === S.idx ? 2 : 1);
  if (i === S.idx) { v.muted = S.mute || S.forced; v.play().catch(() => {}); }
}

/* ---------- Pemutaran ---------- */
function rlLoad(i, level) {   // level: 2 = aktif, 1 = siap, 0 = lepas
  const el = rl && rl.feed.querySelector(`.rl-it[data-i="${i}"]`); if (!el) return null;
  const v = el.querySelector('video'), x = rl.list[i];
  if (level > 0) { if (!v.getAttribute('src')) { v.src = x.url; v.preload = level >= 2 ? 'auto' : 'metadata'; if (level === 2) el.classList.add('wait'); } else if (level >= 2) v.preload = 'auto'; }
  else if (v.getAttribute('src')) { try { v.pause(); } catch (e) { /* abaikan */ } if (v.dataset.blob) { URL.revokeObjectURL(v.dataset.blob); delete v.dataset.blob; } v.removeAttribute('src'); v.load(); el.classList.remove('wait', 'bad'); el._try = 0; clearTimeout(el._skip); const bb = el.querySelector('.rl-bad'); if (bb) bb.remove(); }
  return v;
}
function rlActive(i, force) {
  const S = rl; if (!S || i < 0 || i >= S.list.length || (i === S.idx && !force)) return;
  const old = S.idx; S.idx = i; S.paused = false; rlSeenMark(S.list[i]);
  S.feed.querySelectorAll('.rl-it.paused').forEach(e => e.classList.remove('paused'));
  for (let k = Math.max(0, i - 1); k <= Math.min(S.list.length - 1, i + 2); k++) {
    const lv = k === i ? 2 : rlLazy() ? (k === i + 1 ? 1 : 0) : k === i + 1 ? 3 : (k === i - 1 || k === i + 2) ? 1 : 0;
    const v = rlLoad(k, lv); if (v && k !== i) v.pause();
  }
  for (let k = 0; k < S.list.length; k++) if (k < i - 1 || k > i + 2) rlLoad(k, 0);
  const v = rlVid(i); if (!v) return;
  try { v.currentTime = 0; } catch (e) { /* abaikan */ }
  v.muted = S.mute;
  const p = v.play();
  if (p && p.catch) p.catch(() => { v.muted = true; S.forced = true; anToast('Ketuk layar untuk menyalakan suara'); v.play().catch(() => {}); });
  if (i >= S.list.length - 3) rlMore(false);
  if (old !== i && !$('#rlSh').hidden) { S.kom = i; rlKomenLoad(); }
}
function rlGo(i) { const S = rl; if (!S || i < 0 || i >= S.list.length) return; const el = S.feed.querySelector(`.rl-it[data-i="${i}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function rlToggle(i) {
  const S = rl; if (!S) return; const v = rlVid(i), el = S.feed.querySelector(`.rl-it[data-i="${i}"]`); if (!v) return;
  if (S.forced && v.muted) { v.muted = false; S.mute = false; S.forced = false; rlLsSet('rl_mute', '0'); $('#rlSnd').innerHTML = anIc('vol'); return; }
  if (v.paused) { v.play().catch(() => {}); S.paused = false; el.classList.remove('paused'); } else { v.pause(); S.paused = true; el.classList.add('paused'); }
}

/* ---------- Aksi ---------- */
async function rlLike(i, fromDouble) {
  const S = rl; if (!S) return; const x = S.list[i]; if (!x) return;
  if (!anLogged()) return anLogin();
  if (fromDouble && x.liked) return;
  const was = x.liked, el = S.feed.querySelector(`.rl-it[data-i="${i}"]`);
  const paint = () => { const b = el.querySelector('[data-a="like"]'); b.classList.toggle('on', x.liked); b.innerHTML = anIc('heart', x.liked) + `<small>${rlNum(x.likes)}</small>`; };
  x.liked = !was; x.likes += was ? -1 : 1; paint();
  const r = await anCall('reels_like', { p_id: x.id }, true);
  if (r.error) { x.liked = was; x.likes += was ? 1 : -1; paint(); return anToast(rlErr(r)); }
  x.liked = r.liked; x.likes = +r.likes; paint();
}
function rlClick(e) {
  const S = rl; if (!S) return;
  const el = e.target.closest('.rl-it'); if (!el) return; const i = +el.dataset.i, x = S.list[i];
  const b = e.target.closest('[data-a]');
  if (b) {
    const a = b.dataset.a;
    if (a === 'like') rlLike(i);
    else if (a === 'kom') rlKomenOpen(i);
    else if (a === 'share') rlShare(x);
    else if (a === 'del') rlDel(i);
    else if (a === 'fol') rlFollow(x, b);
    else if (a === 'retry') rlRetry(el);
    else if (a === 'open') window.open(x.url, '_blank', 'noopener');
    else if (a === 'skip') rlGo(i + 1);
    return;
  }
  if (e.target.closest('a')) return;
  const cap = e.target.closest('.rl-cap'); if (cap) { cap.classList.toggle('open'); return; }
  const now = Date.now();
  if (now - S.lastTap < 300) {
    clearTimeout(S.tapT); S.lastTap = 0;
    const r = el.getBoundingClientRect(), h = document.createElement('span'); h.className = 'rl-hp'; h.innerHTML = anIc('heart', true);
    h.style.left = (e.clientX - r.left) + 'px'; h.style.top = (e.clientY - r.top) + 'px'; el.appendChild(h); setTimeout(() => h.remove(), 800);
    rlLike(i, true); return;
  }
  S.lastTap = now; clearTimeout(S.tapT); S.tapT = setTimeout(() => { S.lastTap = 0; rlToggle(i); }, 280);
}
async function rlFollow(x, btn) {
  if (!anLogged()) return anLogin();
  const u = x.u; if (!u || u.uid < 0) return;
  const r = await anCall('anime_ikut_toggle', { p_uid: u.uid }, true); if (r.error) return anToast(rlErr(r));
  rl.list.forEach(y => { if (y.u && y.u.uid === u.uid) y.u.saya_ikuti = !!r.ikut; });
  rl.feed.querySelectorAll(`.rl-it[data-uid="${u.uid}"] .rl-fol`).forEach(b => { b.hidden = !!r.ikut; });
  anToast(r.ikut ? 'Mulai mengikuti' : 'Berhenti mengikuti');
}
async function rlShare(x) {
  const url = location.origin + location.pathname + '#anime/reels/' + x.id;
  try { if (navigator.share) { await navigator.share({ title: 'Reels AnimeLynn', text: x.caption || 'Reels AnimeLynn', url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); anToast('Link disalin'); } catch (e) { prompt('Salin link:', url); }
}
async function rlDel(i) {
  const S = rl; const x = S.list[i]; if (!x || !(await konfirm('Hapus reels ini? (video di CDN tetap ada, tapi hilang dari website)'))) return;
  const r = await anCall('reels_hapus', { p_id: x.id }, true); if (r.error) return anToast(rlErr(r));
  anToast('Reels dihapus');
  const el = S.feed.querySelector(`.rl-it[data-i="${i}"]`); if (el) { const v = el.querySelector('video'); v.pause(); v.removeAttribute('src'); v.load(); el.style.display = 'none'; el.classList.add('gone'); S.io.unobserve(el); }
  const nx = S.feed.querySelector(`.rl-it[data-i="${i + 1}"]`); if (nx) nx.scrollIntoView({ block: 'start' });
}

/* ---------- Komentar ---------- */
function rlKomenOpen(i) { const S = rl; S.kom = i; $('#rlSh').hidden = false; rlKomenLoad(); }
async function rlKomenLoad() {
  const S = rl; if (!S) return; const x = S.list[S.kom]; if (!x) return;
  const list = $('#rlKl'); $('#rlShT').textContent = 'Komentar'; list.innerHTML = '<p class="note">Memuat…</p>';
  const mine = c => isOwner() || (chat && c.uid > 0 && c.uid === chat.uid) || x.mine;
  const load = async () => {
    const r = await anCall('reels_komen_baca', { p_id: x.id });
    if (rl !== S || S.list[S.kom] !== x) return;
    if (!Array.isArray(r)) { list.innerHTML = `<p class="note">${esc(rlErr(r))}</p>`; return; }
    x.komen = r.length; $('#rlShT').textContent = 'Komentar (' + r.length + ')';
    const b = S.feed.querySelector(`.rl-it[data-id="${x.id}"] [data-a="kom"] small`); if (b) b.textContent = rlNum(x.komen);
    list.innerHTML = r.length ? r.map(c => `<div class="an-k"><div class="an-k-a">${avaHtml(c.uid, c.username)}</div><div class="an-k-b"><div class="an-k-h"><a class="an-ul-n" href="#anime/u/${c.uid}">${nameHtml(c.username, c.role)}</a>${anLvlTag(c)}<time>${anAgo(c.created_at)}</time>${mine(c) ? `<button type="button" class="an-kx" data-id="${c.id}">Hapus</button>` : ''}</div><p>${esc(c.isi)}</p></div></div>`).join('') : '<p class="note">Belum ada komentar. Jadilah yang pertama.</p>';
    loadPps(r.map(c => ({ uid: c.uid, pv: c.pv })));
  };
  S.komReload = load;
  const f = $('#rlKf'), inp = $('#rlKi');
  inp.onfocus = () => { if (!anLogged()) { inp.blur(); anLogin(); } };
  f.onsubmit = async e => {
    e.preventDefault(); if (!anLogged()) return anLogin();
    const t = inp.value.trim(); if (!t) return;
    const r = await anCall('reels_komen_kirim', { p_id: x.id, p_isi: t }, true);
    if (r.error) return anToast(rlErr(r));
    inp.value = ''; load();
  };
  list.onclick = async e => {
    const b = e.target.closest('.an-kx'); if (!b || !(await konfirm('Hapus komentar ini?'))) return;
    const r = await anCall('reels_komen_hapus', { p_komen: +b.dataset.id }, true);
    if (r.error) anToast(rlErr(r)); else load();
  };
  load();
}

/* ---------- Panel Owner Reels: kunci & penyimpanan (reels-v2-setup.sql) ---------- */
async function rlCfgOpen() {
  const S = rl; if (!S || !isOwner()) return;
  const box = $('#rlUs'); box.hidden = false;
  const pv = rlVid(S.idx); if (pv) pv.pause();
  box.innerHTML = `<div class="rl-sh-b rl-ub"><div class="rl-sh-h"><b>Panel Owner Reels</b><button type="button" class="rl-ib" id="rlCx" aria-label="Tutup">${rlSvg(RL_D.x)}</button></div><div class="rl-ubody" id="rlCb"><p class="note">Memuat…</p></div></div>`;
  const close = () => { box.hidden = true; box.innerHTML = ''; };
  $('#rlCx').onclick = close; box.onclick = e => { if (e.target === box) close(); };
  const r = await anCall('reels_cfg_baca');
  const body = $('#rlCb'); if (!body) return;
  if (!r || r.error) { body.innerHTML = `<p class="err">${esc(r && r.error === 'belum_aktif' ? 'Belum aktif. Jalankan reels-v2-setup.sql di Supabase (setelah reels-setup.sql).' : rlErr(r || { error: 'koneksi' }))}</p>`; return; }
  const mode = r.mode === 'catbox' ? 'yonz' : (r.mode || 'auto');
  body.innerHTML = `<label class="fld">Mode simpan video<select id="rlcM"><option value="auto"${mode === 'auto' ? ' selected' : ''}>Otomatis (server sendiri dulu, gagal → CDN Yonz)</option><option value="server"${mode === 'server' ? ' selected' : ''}>Server sendiri saja (panel Pterodactyl)</option><option value="yonz"${mode === 'yonz' ? ' selected' : ''}>CDN Yonz saja (cdn.yonz.cloud)</option></select></label>
    <label class="fld">Alamat server sendiri (https)<input id="rlcU" type="url" autocomplete="off" placeholder="https://reels.domainmu.com" value="${esc(r.server_url || '')}"></label>
    <label class="fld">Kunci server (KEY di .env)<input id="rlcK" type="password" autocomplete="off" placeholder="${r.server_key_ada ? 'Sudah terisi (kosong = tidak diubah, - = hapus)' : 'sama dengan KEY di folder reels-storage'}"></label>
    <div class="row"><button type="button" class="btn ghost" id="rlcG">Buat kunci acak</button><button type="button" class="btn ghost" id="rlcC" hidden>Salin isi .env</button></div>
    <p class="note" id="rlcSt"></p><p class="err" id="rlcEr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="rlcT">Tes server</button><button type="button" class="btn" id="rlcS">Simpan</button></div>
    <p class="hint">Server sendiri = folder reels-storage di panel Pterodactyl (lihat README). Alamatnya harus https supaya video bisa diputar di website. Kunci tidak pernah ditampilkan lagi setelah disimpan.</p>
    <hr><label class="fld">Gambar loading Reels (diunggah ke CDN Zass)<input id="rlcPF" type="file" accept="image/jpeg,image/png,image/webp"></label>
    <div class="row"><img id="rlcPI" alt="" style="max-width:110px;max-height:150px;border-radius:12px;object-fit:cover" ${rlPosterUrl ? `src="${esc(rlPosterUrl)}"` : 'hidden'}>
      <button type="button" class="btn" id="rlcPS">Pasang gambar</button><button type="button" class="btn ghost" id="rlcPH"${rlPosterUrl ? '' : ' hidden'}>Hapus gambar</button></div>
    <p class="note" id="rlcPM"></p>
    <p class="hint">Tampil sebagai latar layar "Memuat reels…" dan sampul video sebelum diputar. Butuh cdn-profil-setup.sql di Supabase.</p>`;
  { const pm = $('#rlcPM'), pf = $('#rlcPF');
    const simpanP = async v => {   // v = link CDN Zass atau '' (hapus)
      if (v) await api('/rest/v1/site_setting?on_conflict=k', { method: 'POST', body: { k: 'reels_poster', v, updated_at: new Date().toISOString() }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      else await api('/rest/v1/site_setting?k=eq.reels_poster', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      rlPosterUrl = v; try { v ? localStorage.setItem('rl_poster', v) : localStorage.removeItem('rl_poster'); } catch (e) { /* abaikan */ } rlPosterTerap();
    };
    pf.onchange = () => { const f = pf.files[0], im = $('#rlcPI'); if (f) { im.src = URL.createObjectURL(f); im.hidden = false; pm.textContent = ''; } };
    $('#rlcPS').onclick = async () => {
      const f = pf.files[0]; if (!f) { pm.textContent = 'Pilih gambar dulu.'; return; }
      pm.textContent = 'Mengunggah ke CDN Zass…'; $('#rlcPS').disabled = true;
      try { const u = await esrUpload(f, f.name || 'reels.jpg'); await simpanP(u); pm.textContent = 'Gambar loading terpasang ✓'; $('#rlcPH').hidden = false; }
      catch (e) { pm.textContent = e.userMsg || 'Gagal: ' + (e.message || e) + ' (sudah menjalankan cdn-profil-setup.sql?)'; }
      $('#rlcPS').disabled = false;
    };
    $('#rlcPH').onclick = async () => { try { await simpanP(''); $('#rlcPI').hidden = true; $('#rlcPH').hidden = true; pm.textContent = 'Gambar dihapus.'; } catch (e) { pm.textContent = 'Gagal menghapus.'; } };
  }
  const st = $('#rlcSt'), er = $('#rlcEr');
  // Kunci server dibuat sendiri (bukan dari pihak lain): buat acak di sini, simpan di sini, tempel yang sama di .env server
  $('#rlcG').onclick = () => {
    const b = new Uint8Array(20); crypto.getRandomValues(b);
    const k = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    const ki = $('#rlcK'); ki.type = 'text'; ki.value = k;
    $('#rlcC').hidden = false; er.textContent = '';
    st.textContent = 'Kunci dibuat. Tekan Simpan, lalu tempel kunci yang sama di .env server (tombol Salin isi .env).';
  };
  $('#rlcC').onclick = async () => {
    const txt = `KEY=${$('#rlcK').value.trim()}\nPUBLIC_URL=${$('#rlcU').value.trim().replace(/\/+$/, '')}\nREELS_PORT=\nMAX_MB=25\nQUOTA_MB=0\n`;
    try { await navigator.clipboard.writeText(txt); st.textContent = 'Tersalin. Tempel ke file .env di folder reels-storage (isi REELS_PORT dengan port server).'; }
    catch (e) { st.textContent = ''; er.textContent = 'Gagal menyalin. Salin manual: KEY=' + $('#rlcK').value.trim(); }
  };
  $('#rlcT').onclick = async () => {
    er.textContent = ''; const u = $('#rlcU').value.trim().replace(/\/+$/, '');
    if (!/^https:\/\//.test(u)) { er.textContent = RL_ERR.url_tidak_valid; return; }
    st.textContent = 'Menghubungi server…';
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 8000);
    try {
      const x = await fetch(u + '/ping', { signal: ac.signal }); const j = await x.json();
      st.textContent = j && j.ok ? `Server aktif ✓ · ${j.file} video · terpakai ${j.terpakai_mb} MB` : 'Server menjawab tapi bukan server Reels.';
    } catch (e) { st.textContent = ''; er.textContent = 'Server tidak terjangkau dari browser (cek alamat https, port, dan apakah server sedang Start).'; }
    clearTimeout(tm);
  };
  $('#rlcS').onclick = async () => {
    er.textContent = ''; st.textContent = 'Menyimpan…'; $('#rlcS').disabled = true;
    const x = await anCall('reels_cfg_simpan', { p_data: { mode: $('#rlcM').value, server_url: $('#rlcU').value.trim(), server_key: $('#rlcK').value.trim() } });
    $('#rlcS').disabled = false;
    if (x && x.error) { st.textContent = ''; er.textContent = rlErr(x); return; }
    anToast('Pengaturan Reels tersimpan'); close();
  };
}

/* ---------- Upload ---------- */
const rlFmtMB = b => (b / 1048576).toFixed(1) + ' MB';
function rlMeta(file) {
  return new Promise((ok, no) => {
    const v = document.createElement('video'), u = URL.createObjectURL(file); v.preload = 'metadata'; v.muted = true; v.playsInline = true;
    const done = f => { URL.revokeObjectURL(u); f(); };
    v.onloadedmetadata = () => {
      if (!isFinite(v.duration) || !v.videoWidth) return done(() => no(new Error('Video tidak bisa dibaca browser ini. Coba format MP4 / WebM.')));
      done(() => ok({ dur: v.duration, w: v.videoWidth, h: v.videoHeight }));
    };
    v.onerror = () => done(() => no(new Error('Video tidak bisa dibaca browser ini. Coba format MP4 / WebM.')));
    v.src = u;
  });
}
function rlMetaUrl(url) {
  return new Promise((ok, no) => {
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.playsInline = true;
    const tm = setTimeout(() => done(() => no(new Error('Video dari link tidak bisa dibaca (waktu habis). Pastikan link langsung ke file video.'))), 20000);
    const done = f => { clearTimeout(tm); v.removeAttribute('src'); try { v.load(); } catch (e) { /* abaikan */ } f(); };
    v.onloadedmetadata = () => { if (!isFinite(v.duration)) return done(() => no(new Error('Durasi video dari link tidak terbaca.'))); done(() => ok({ dur: v.duration })); };
    v.onerror = () => done(() => no(new Error('Video dari link tidak bisa diputar browser ini. Coba format MP4 / WebM.')));
    v.src = url;
  });
}
/* kompres: putar video di tab, gambar ke canvas, rekam ulang dengan bitrate sesuai target <= 20 MB (butuh sebanyak durasi video) */
function rlEncode(file, meta, mime, factor, onProg, ctl) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video'), url = URL.createObjectURL(file); v.playsInline = true; v.preload = 'auto'; v.src = url;
    const dur = meta.dur, aBps = 96000;
    const vBps = Math.max(250000, Math.min(8000000, Math.floor((19 * 1048576 * 8 * 0.9 * factor) / dur - aBps)));
    const mx = vBps < 900000 ? 960 : 1280, sc = Math.min(1, mx / Math.max(meta.w, meta.h));
    const W = Math.max(2, Math.round(meta.w * sc / 2) * 2), H = Math.max(2, Math.round(meta.h * sc / 2) * 2);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', { alpha: false });
    const stream = cv.captureStream(30); let ac = null, rec = null, iv = 0, dead = false;
    const chunks = [];
    const clean = () => { dead = true; clearInterval(iv); try { v.pause(); } catch (e) { /* abaikan */ } URL.revokeObjectURL(url); try { if (ac) ac.close(); } catch (e) { /* abaikan */ } stream.getTracks().forEach(t => t.stop()); };
    ctl.stop = () => { if (dead) return; try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } } catch (e) { /* abaikan */ } clean(); reject(new Error('batal')); };
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)(); const src = ac.createMediaElementSource(v), dst = ac.createMediaStreamDestination();
      src.connect(dst); dst.stream.getAudioTracks().forEach(t => stream.addTrack(t)); if (ac.state === 'suspended') ac.resume();
    } catch (e) { ac = null; }
    try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: vBps, audioBitsPerSecond: aBps }); } catch (e) { clean(); return reject(new Error('Browser gagal memulai perekam video.')); }
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onerror = () => { clean(); reject(new Error('Perekam video error.')); };
    rec.onstop = () => { if (dead) return; const blob = new Blob(chunks, { type: mime.split(';')[0] }); clean(); resolve(blob); };
    v.onerror = () => { clean(); reject(new Error('Video gagal diputar untuk dikompres.')); };
    v.onended = () => { clearInterval(iv); cx.drawImage(v, 0, 0, W, H); setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 300); };
    v.onloadeddata = () => {
      rec.start(1000); v.play().then(() => {
        iv = setInterval(() => { if (dead) return; cx.drawImage(v, 0, 0, W, H); onProg(Math.min(1, v.currentTime / dur)); }, 33);
      }).catch(() => { clean(); reject(new Error('Browser menolak memutar video untuk dikompres.')); });
    };
  });
}
async function rlCompress(file, meta, onProg, ctl) {
  const mimes = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = typeof MediaRecorder !== 'undefined' ? mimes.find(m => MediaRecorder.isTypeSupported(m)) : '';
  if (!mime) throw new Error('Browser ini tidak bisa mengompres video. Pakai Chrome terbaru, atau kecilkan video ke 20 MB dulu.');
  for (let a = 0; a < 2; a++) {
    const out = await rlEncode(file, meta, mime, a ? 0.55 : 1, onProg, ctl);
    if (out.size <= RL_MAX_BYTES) return out;
    onProg(0);
  }
  throw new Error('Hasil kompres masih lebih dari 20 MB. Coba video yang lebih pendek.');
}
async function rlSend(blob, onProg, ctl, link) {
  const h = {}; if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  return new Promise((resolve, reject) => {
    const fd = new FormData(); fd.append('token', tokenNow() || '');
    if (link) fd.append('link', link);
    else { const ext = /webm/.test(blob.type) ? 'webm' : /quicktime/.test(blob.type) ? 'mov' : 'mp4'; fd.append('file', blob, 'reel.' + ext); }
    const x = new XMLHttpRequest(); x.open('POST', RL_EDGE); x.setRequestHeader('apikey', cfg.SUPABASE_ANON_KEY);
    Object.keys(h).forEach(k => x.setRequestHeader(k, h[k]));
    x.upload.onprogress = e => { if (e.lengthComputable) onProg(e.loaded / e.total); };
    x.onload = () => {
      if (x.status === 404) return reject(new Error('Fungsi reels-upload belum dipasang di Supabase (lihat README).'));
      if (x.status === 401 || x.status === 403) return reject(new Error('Fungsi reels-upload menolak: matikan "Enforce JWT Verification" di pengaturan fungsinya.'));
      let j = null; try { j = JSON.parse(x.responseText); } catch (e) { /* abaikan */ }
      if (!j) return reject(new Error('Balasan server tidak dikenal (HTTP ' + x.status + ').'));
      if (j.error) return reject(new Error(rlErr(j)));
      if (!j.url) return reject(new Error('Balasan server tidak berisi alamat video.'));
      resolve({ url: j.url, size: +j.size || 1 });
    };
    x.onerror = () => reject(new Error('Koneksi terputus saat upload. Coba lagi.'));
    x.onabort = () => reject(new Error('batal'));
    ctl.xhr = x; x.send(fd);
  });
}
function rlUploadOpen() {
  const S = rl; if (!S) return;
  if (!anLogged()) return anLogin();
  const box = $('#rlUs'); box.hidden = false;
  const v = rlVid(S.idx); if (v) v.pause();
  const ctl = { stop: null, xhr: null, abort() { try { if (this.stop) this.stop(); } catch (e) { /* abaikan */ } try { if (this.xhr) this.xhr.abort(); } catch (e) { /* abaikan */ } } };
  S.up = { ctl, busy: false, file: null };
  box.innerHTML = `<div class="rl-sh-b rl-ub"><div class="rl-sh-h"><b>Upload Reels</b><button type="button" class="rl-ib" id="rlUx" aria-label="Tutup">${rlSvg(RL_D.x)}</button></div>
    <div class="rl-ubody"><div class="row"><button type="button" class="btn" id="rlTf">Dari perangkat</button><button type="button" class="btn ghost" id="rlTl">Via link</button></div>
      <label class="rl-pick" id="rlPick"><input type="file" id="rlFile" accept="video/*"><strong>Pilih video</strong><span>Maks 2 menit. Maks 20 MB (lebih besar dikompres otomatis).</span></label>
      <label class="fld" id="rlLw" hidden>Link video<input id="rlLu" type="url" autocomplete="off" placeholder="https://… (link langsung .mp4 / .webm / .mov, Google Drive, atau cdn.yonz.cloud)"></label>
      <div id="rlPrev" hidden><video id="rlPv" controls playsinline muted preload="metadata"></video><p class="note" id="rlInfo"></p></div>
      <div id="rlForm" hidden>
        <label class="fld">Keterangan (boleh kosong)<textarea id="rlCap" rows="2" maxlength="150" placeholder="Tulis keterangan…"></textarea></label>
        <div class="rl-bar" id="rlBar" hidden><i></i></div><p class="note" id="rlSt"></p><p class="err" id="rlEr" role="alert"></p>
        <div class="row"><button type="button" class="btn" id="rlGo">Upload</button></div>
        <p class="hint" id="rlHint">Jangan tutup atau pindah tab saat memproses. Video yang dikompres diproses sepanjang durasinya (video 1 menit ≈ 1 menit).</p></div></div></div>`;
  const close = async () => { if (S.up && S.up.busy && !(await konfirm('Batalkan upload yang sedang berjalan?'))) return; ctl.abort(); box.hidden = true; box.innerHTML = ''; S.up = null; };
  $('#rlUx').onclick = close; box.onclick = e => { if (e.target === box) close(); };
  let meta = null, file = null, pu = '', via = 'file';
  const tab = v => {
    if (S.up && S.up.busy) return; via = v;
    $('#rlTf').className = v === 'file' ? 'btn' : 'btn ghost'; $('#rlTl').className = v === 'link' ? 'btn' : 'btn ghost';
    $('#rlLw').hidden = v !== 'link'; $('#rlPick').hidden = v !== 'file' || !!file; $('#rlPrev').hidden = v !== 'file' || !file;
    $('#rlForm').hidden = v === 'file' ? !file : false; $('#rlEr').textContent = '';
    $('#rlHint').textContent = v === 'link' ? 'Server mengambil video dari link lalu menyimpannya ke CDN Yonz. Maks 20 MB & 2 menit. Link Google Drive harus dibagikan "siapa saja yang memiliki link".' : 'Jangan tutup atau pindah tab saat memproses. Video yang dikompres diproses sepanjang durasinya (video 1 menit ≈ 1 menit).';
  };
  $('#rlTf').onclick = () => tab('file'); $('#rlTl').onclick = () => tab('link');
  $('#rlFile').onchange = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    $('#rlEr').textContent = ''; $('#rlPrev').hidden = true; $('#rlForm').hidden = true;
    if (!/^video\//.test(f.type) && !/\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name)) { anToast('File harus berupa video'); return; }
    try { meta = await rlMeta(f); } catch (err) { anToast(err.message); return; }
    if (meta.dur > RL_MAX_DUR + 0.5) { anToast(`Durasi ${Math.round(meta.dur)} detik. Maksimal 2 menit (120 detik).`); return; }
    file = f; if (pu) URL.revokeObjectURL(pu); pu = URL.createObjectURL(f);
    $('#rlPv').src = pu; $('#rlPrev').hidden = false; $('#rlPick').hidden = true; $('#rlForm').hidden = false;
    const big = f.size > RL_MAX_BYTES;
    $('#rlInfo').textContent = `${Math.round(meta.dur)} detik · ${rlFmtMB(f.size)}${big ? ' · akan dikompres ke ≤ 20 MB' : ''}`;
  };
  $('#rlGo').onclick = async () => {
    if (S.up.busy || (via === 'file' && !file)) return;
    const er = $('#rlEr'), st = $('#rlSt'), bar = $('#rlBar'), fill = bar.firstElementChild;
    const link = via === 'link' ? $('#rlLu').value.trim() : '';
    if (via === 'link' && !link) { er.textContent = RL_ERR.link_kosong; return; }
    if (via === 'link' && !/^https?:\/\/\S{4,800}$/i.test(link)) { er.textContent = RL_ERR.link_tidak_valid; return; }
    er.textContent = ''; bar.hidden = false; S.up.busy = true; $('#rlGo').disabled = true; $('#rlCap').disabled = true; $('#rlLu').disabled = true; $('#rlTf').disabled = true; $('#rlTl').disabled = true; $('#rlPv').pause();
    const prog = (txt, p) => { st.textContent = txt + ' ' + Math.round(p * 100) + '%'; fill.style.width = (p * 100) + '%'; };
    try {
      const izin = await anCall('reels_izin', {}, true); if (izin.error) throw new Error(rlErr(izin));
      let blob = null, url, durasi, ukuran;
      if (via === 'link') {
        st.textContent = 'Server mengambil video dari link & memindahkan ke CDN Yonz…'; fill.style.width = '100%';
        const up = await rlSend(null, () => {}, ctl, link); url = up.url; ukuran = up.size;
        st.textContent = 'Membaca durasi video…';
        const m = await rlMetaUrl(url); durasi = m.dur;
        if (durasi > RL_MAX_DUR + 0.5) throw new Error(`Durasi ${Math.round(durasi)} detik. Maksimal 2 menit (120 detik).`);
      } else {
        blob = file;
        if (file.size > RL_MAX_BYTES) { prog('Mengompres…', 0); blob = await rlCompress(file, meta, p => prog('Mengompres…', p), ctl); }
        prog('Mengunggah…', 0);
        const up = await rlSend(blob, p => { if (p >= 1) { st.textContent = 'Memindahkan ke CDN Yonz…'; fill.style.width = '100%'; } else prog('Mengunggah…', p); }, ctl);
        url = up.url; durasi = meta.dur; ukuran = blob.size;
      }
      st.textContent = 'Menyimpan…';
      const r = await anCall('reels_simpan', { p_url: url, p_caption: $('#rlCap').value, p_durasi: Math.round(durasi * 10) / 10, p_ukuran: ukuran }, true);
      if (r.error) throw new Error(rlErr(r));
      S.up.busy = false; box.hidden = true; box.innerHTML = ''; S.up = null; anToast('Reels terupload');
      if (location.hash === '#anime/reels/' + r.id) { rlView(location.hash); } else location.hash = '#anime/reels/' + r.id;
    } catch (err) {
      if (!rl || rl !== S || !S.up) return;
      S.up.busy = false; $('#rlGo').disabled = false; $('#rlCap').disabled = false; $('#rlLu').disabled = false; $('#rlTf').disabled = false; $('#rlTl').disabled = false; bar.hidden = true; st.textContent = '';
      if (err.message !== 'batal') er.textContent = err.message || 'Upload gagal.';
    }
  };
}

/* ---------- Tab Reels di profil (kotak-kotak video) ---------- */
async function rlProfilGrid(box, uid) {
  box.innerHTML = '<p class="note">Memuat…</p>';
  let off = 0, all = 0;
  const load = async first => {
    const r = await anCall('reels_feed', { p_mode: 'user', p_uid: uid, p_offset: off, p_limit: 12 }, true);
    if (!document.body.contains(box)) return;
    if (r.error) { box.innerHTML = `<p class="note">${esc(rlErr(r))}</p>`; return; }
    const l = anArr(r.list); off += l.length; all += l.length;
    const tiles = l.map(x => `<a class="rl-gi" href="#anime/reels/${x.id}"><video muted playsinline preload="metadata" src="${esc(x.url)}#t=0.1"></video><span>${anIc('heart', true)} ${rlNum(x.likes)}</span></a>`).join('');
    if (first) box.innerHTML = all ? '<div class="rl-grid"></div>' : '<p class="note">Belum ada reels.</p>';
    const g = box.querySelector('.rl-grid'); if (g) g.insertAdjacentHTML('beforeend', tiles);
    const old = box.querySelector('.rl-more'); if (old) old.remove();
    if (l.length === 12) { box.insertAdjacentHTML('beforeend', '<p class="row rl-more"><button type="button" class="mini">Muat lebih banyak</button></p>'); box.querySelector('.rl-more button').onclick = () => load(false); }
  };
  load(true);
}
