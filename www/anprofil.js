/* ANIMELYN v68: Profil (History, Pengikut, Mengikuti, Teman, Cari) + level/role + panel Owner "Level & Logo".
   Alamat: #anime/u (profil saya), #anime/u/<uid> (profil orang), #anime/owner/role (Owner: logo & kecepatan level).
   SQL: anime-v5-setup.sql. Memakai dari animelyn.js & app.js: $, app, esc, anCall, anErrTxt, anToast, anLogged, anLogin, anPosterHtml, anEpL, anAgo, AN_ERR, nameHtml, avaHtml, loadPps, isOwner, chat, myUid, OWNER_NAME. */
'use strict';
Object.assign(AN_ERR, { logo_terlalu_besar: 'Logo terlalu besar.', logo_tidak_valid: 'Logo harus emoji/teks pendek, link https, atau gambar.', tidak_valid: 'Data tidak valid.', banner_terlalu_besar: 'Banner terlalu besar (maks 25 KB).', banner_tidak_valid: 'Banner harus gambar upload atau link Google Drive.', bio_terlalu_panjang: 'Bio maksimal 160 huruf.', sudah_punya_lover: 'Kamu sudah punya Lover.', target_punya_lover: 'Orang itu sudah punya Lover.', belum_7_hari: 'Belum 7 hari bersama, belum bisa dilepas.', owner_tidak_bisa: 'Owner tidak bisa punya Lover.', tidak_ada_permintaan: 'Permintaan sudah tidak ada.' });

const anLogo = (l, nama) => { // gambar buatan Owner, atau bentuk bawaan (bukan emoji) menurut nama role
  l = String(l || '');
  if (/^(https:\/\/|data:image\/(png|jpeg|webp|gif);base64,)/.test(l)) return `<img class="an-lg" src="${esc(l)}" alt="">`;
  return `<span class="an-dot r-${String(nama || '').toLowerCase().replace(/[^a-z]/g, '')}"></span>`;
};
const anLvlHtml = u => `<span class="an-lvl">lvl ${u.lvl} ${esc(u.role_nama || '')} ${anLogo(u.logo, u.role_nama)}</span>`;
const anLvlTag = u => u && u.lvl ? `<span class="an-lvl">lvl ${u.lvl} ${anLogo(u.logo, u.role_nama)}</span>` : ''; // badge komentar & Chat Global: hanya "lvl N [logo]" (nama role cuma di profil)
const anRp = n => { n = +n || 0; return typeof saldoTxt === 'function' ? saldoTxt(n) : (n / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 }) + 'k'; };   // 500 -> "0,5k"
const anUName = u => (u.uid === 0 ? OWNER_NAME : u.username) || '?';
const anMenit = d => d >= 3600 ? Math.floor(d / 3600) + ' jam ' + Math.floor(d % 3600 / 60) + ' mnt' : Math.max(1, Math.round(d / 60)) + ' mnt';
let anPTab = 'history', anPQ = '', anPScroll = '';

/* ---------- Tema terang / gelap (Auto = ikut perangkat). Tersimpan di perangkat ini. ---------- */
const AN_TEMA = [['auto', 'Auto'], ['terang', 'Terang'], ['gelap', 'Gelap']];
const anTemaNow = () => { try { const t = localStorage.getItem('tema'); return t === 'terang' || t === 'gelap' ? t : 'auto'; } catch (e) { return 'auto'; } };
const anTemaHtml = () => `<button type="button" class="mini an-tema" title="Ganti tema">Tema: ${AN_TEMA.find(x => x[0] === anTemaNow())[1]}</button>`;
document.addEventListener('click', e => {
  const b = e.target.closest('.an-tema'); if (!b) return;
  const n = AN_TEMA[(AN_TEMA.findIndex(x => x[0] === anTemaNow()) + 1) % 3][0];
  try { n === 'auto' ? localStorage.removeItem('tema') : localStorage.setItem('tema', n); } catch (er) { /* abaikan */ }
  if (n === 'auto') delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = n;
  document.querySelectorAll('.an-tema').forEach(x => { x.textContent = 'Tema: ' + AN_TEMA.find(y => y[0] === n)[1]; });
});

/* ---------- Banner / latar profil ---------- */
const anDriveId = u => (String(u).match(/\/d\/([\w-]+)/) || String(u).match(/[?&]id=([\w-]+)/) || [])[1] || '';
function anBannerSrc(b) { // -> { src, fb }
  b = String(b || ''); if (!b) return null;
  if (/^data:image\//.test(b) || /^https:\/\/lh3\.googleusercontent\.com\//.test(b) || /^https:\/\/([a-z0-9-]+\.)*zass\.in\//.test(b)) return { src: b, fb: '' };
  const id = anDriveId(b); return id ? { src: `https://lh3.googleusercontent.com/d/${id}`, fb: `https://drive.google.com/thumbnail?id=${id}&sz=w2000` } : null;
}
async function anBannerKompres(file) { // gambar -> JPEG rasio 3:1, maks 25 KB (turun kualitas lalu ukuran)
  const url = URL.createObjectURL(file);
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('gambar')); i.src = url; });
  URL.revokeObjectURL(url);
  const MAX = 25 * 1024; let w = 960, h = 320;
  for (let k = 0; k < 8; k++) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const sr = im.width / im.height, tr = w / h; let sw = im.width, sh = im.height, sx = 0, sy = 0;
    if (sr > tr) { sw = im.height * tr; sx = (im.width - sw) / 2; } else { sh = im.width / tr; sy = (im.height - sh) / 2; }
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(im, sx, sy, sw, sh, 0, 0, w, h); // v93: latar putih, PNG transparan tidak jadi hitam di JPEG
    for (const q of [0.8, 0.65, 0.5, 0.38, 0.28]) {
      const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
      if (b && b.size <= MAX) return { url: await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }), kb: b.size / 1024, w, h };
    }
    w = Math.round(w * 0.82); h = Math.round(h * 0.82);
  }
  throw new Error('besar');
}
async function anBannerBlob(file) { // v319 (akun biasa): JPEG rasio 3:1 (maks 1200x400), diunggah ke CDN Zass
  const url = URL.createObjectURL(file);
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('gambar')); i.src = url; });
  URL.revokeObjectURL(url);
  const w = 1200, h = 400, c = document.createElement('canvas'); c.width = w; c.height = h;
  const sr = im.width / im.height, tr = w / h; let sw = im.width, sh = im.height, sx = 0, sy = 0;
  if (sr > tr) { sw = im.height * tr; sx = (im.width - sw) / 2; } else { sh = im.width / tr; sy = (im.height - sh) / 2; }
  const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(im, sx, sy, sw, sh, 0, 0, w, h);
  for (const q of [0.88, 0.78, 0.66, 0.54]) { const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', q)); if (b && (b.size <= 600 * 1024 || q === 0.54)) return { blob: b, kb: b.size / 1024, w, h }; }
  throw new Error('besar');
}
function anBannerEditor(uid, has) {
  let pending = '';
  const f = $('#anBF'), info = $('#anBI');
  f.onchange = async () => {
    pending = ''; if (!f.files[0]) { info.textContent = ''; return; }
    info.textContent = 'Mengompres…';
    try { const r = isOwner() ? await anBannerKompres(f.files[0]) : await anBannerBlob(f.files[0]); pending = isOwner() ? r.url : r; info.textContent = `Siap: ${r.kb.toFixed(1)} KB (${r.w}×${r.h})${isOwner() ? '' : ', diunggah ke CDN Zass'}. Tekan Simpan.`; }
    catch (e) { info.textContent = 'Gambar tidak bisa dibaca atau terlalu rumit.'; }
  };
  const simpan = async v => { const x = await anCall('anime_banner_simpan', { p_banner: v }, true); if (x.error) return anToast(anErrTxt(x)); anToast(v ? 'Banner tersimpan' : 'Banner dihapus'); anProfil(null); };
  $('#anBS').onclick = async () => {
    const link = $('#anBL').value.trim();
    if (!pending && !link) return anToast('Pilih gambar atau isi link Drive');
    if (!pending && !anBannerSrc(link)) return anToast('Link harus dari Google Drive');
    if (pending && typeof pending === 'object') {   // v319: akun biasa -> CDN Zass, database hanya menyimpan link
      info.textContent = 'Mengunggah ke CDN Zass…'; $('#anBS').disabled = true;
      try { const u = await esrUpload(pending.blob, 'banner.jpg'); $('#anBS').disabled = false; return simpan(u); }
      catch (e) { $('#anBS').disabled = false; info.textContent = e.userMsg || 'Gagal mengunggah ke CDN Zass.'; return; }
    }
    simpan(pending || link);
  };
  if ($('#anBD')) $('#anBD').onclick = () => simpan('');
}

function anUserRow(u, me) {
  return `<div class="an-ur"><a class="an-ur-l" href="#anime/u/${u.uid}">${avaHtml(u.uid, anUName(u))}<span>${nameHtml(anUName(u), u.role)}<small>${anLvlHtml(u)}</small></span></a>${me != null && me !== u.uid ? `<button type="button" class="mini" data-f="${u.uid}">${u.saya_ikuti ? 'Mengikuti' : 'Ikuti'}</button>` : ''}</div>`;
}
async function anProfil(uid) {
  const own = uid == null;
  if (own && !anLogged()) { app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a><section class="notice"><h2>Profil</h2><p>Masuk dulu untuk melihat profilmu.</p><button type="button" class="btn" id="anPL">Masuk</button></section></div>`; $('#anPL').onclick = anLogin; return; }
  app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a><p class="note">Memuat profil…</p></div>`;
  const r = await anCall('anime_profil', own ? {} : { p_uid: uid }, true);
  if (location.hash !== (own ? '#anime/u' : '#anime/u/' + uid)) return;
  if (r.error) { app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a><section class="notice"><p>${esc(anErrTxt(r))}</p></section></div>`; return; }
  const u = r.u, saya = r.saya, me = anLogged() ? myUid() : null, bn = anBannerSrc(r.banner);
  const tabs = saya ? [['history', 'History'], ['reels', 'Reels'], ...(window.mochiDl ? [['unduhan', 'Unduhan']] : []), ['pengikut', 'Pengikut'], ['mengikuti', 'Mengikuti'], ['teman', 'Teman'], ['cari', 'Cari']] : [['pengikut', 'Pengikut'], ['mengikuti', 'Mengikuti'], ['teman', 'Teman'], ['reels', 'Reels']];
  if (!tabs.some(t => t[0] === anPTab)) anPTab = tabs[0][0];
  const pct = u.uid === 0 || !r.sisa ? 100 : Math.round((r.per - r.sisa) / r.per * 100);
  app.innerHTML = `<div class="ani"><a class="back" href="#anime">AnimeLynn</a>
    <section class="an-pf${bn ? ' has-bg' : ''}">${bn ? `<img class="an-pf-bg" src="${esc(bn.src)}" alt="">` : ''}<div class="an-pf-t fx-host" data-uid="${u.uid}">${avaHtml(u.uid, anUName(u))}<div><h1>${nameHtml(anUName(u), u.role)}</h1><span class="idk" data-uid="${u.uid}"></span><div>${anLvlHtml(u)}</div>${r.diikuti_saya && !saya ? '<small class="note">Mengikutimu</small>' : ''}</div></div>
      ${r.bio ? `<p class="an-bio">${esc(r.bio)}</p>` : ''}<div class="an-bar2" title="${u.uid === 0 ? 'Level Owner' : 'Menuju level berikutnya'}"><span style="width:${pct}%"></span></div>
      <small class="note">${u.uid === 0 ? 'Level Owner' : `${saya && +r.mult > 1 ? `Kecepatan level +${Math.round((r.mult - 1) * 100)}% · ` : ''}Total nonton ${anMenit(r.detik)} · Total pendapatan: ${anRp(r.pendapatan)}${r.sisa ? ` · ${anMenit(r.sisa)} lagi ke lvl ${u.lvl + 1}` : ' · level maksimal'}`}</small>
      <div class="an-pf-s"><b>${r.pengikut}</b> pengikut · <b>${r.mengikuti}</b> mengikuti · <b>${r.teman}</b> teman</div>
      ${!saya && me != null ? `<button type="button" class="btn${u.saya_ikuti ? ' ghost' : ''}" id="anFol">${u.saya_ikuti ? 'Berhenti mengikuti' : 'Ikuti'}</button>` : ''}${!saya && me == null ? '<button type="button" class="btn" id="anPL">Masuk untuk mengikuti</button>' : ''}</section>
    <section class="notice an-lv" id="anLv">${anLoverHtml(r, saya, me)}</section>
    ${saya ? `<details class="notice an-bn" id="anEd"><summary>Edit profil: foto &amp; bio</summary>
      <div class="row"><button type="button" class="btn ghost" id="anFt">Ganti foto profil</button></div>
      <label class="fld">Bio (maks 160 huruf)<textarea id="anBio" maxlength="160" rows="2">${esc(r.bio || '')}</textarea></label>
      <div class="row"><button type="button" class="btn" id="anBioS">Simpan bio</button></div></details>` : ''}
    ${saya ? `<details class="notice an-bn" id="anBnr"><summary>Banner / latar profil</summary>
      <label class="fld">${isOwner() ? 'Upload gambar (dikompres otomatis maks 25 KB, disimpan di Supabase)' : 'Upload gambar (diunggah ke CDN Zass, rasio 3:1)'}<input type="file" id="anBF" accept="image/*"></label><small class="note" id="anBI"></small>
      <label class="fld">Atau link Google Drive (tanpa kompres)<input id="anBL" placeholder="https://drive.google.com/file/d/…/view" maxlength="700" autocomplete="off"></label>
      <small class="note">File Drive harus dibagikan “Siapa saja yang memiliki link”. Gambar diambil dari Drive tiap profil dibuka, jadi bisa lebih lambat dari upload.</small>
      <div class="row"><button type="button" class="btn" id="anBS">Simpan</button>${bn ? '<button type="button" class="btn ghost" id="anBD">Hapus banner</button>' : ''}</div></details>` : ''}
    <div class="tabs an-tabs" id="anPT">${tabs.map(([k, n]) => `<button type="button" class="tab" data-t="${k}" aria-selected="${anPTab === k}">${n}</button>`).join('')}</div><div id="anPB"></div></div>`;
  if ($('#anPL')) $('#anPL').onclick = anLogin;
  if (bn && bn.fb) { const g = $('.an-pf-bg'); if (g) g.onerror = () => { g.onerror = null; g.src = bn.fb; }; }
  if (saya) {
    anBannerEditor(u.uid, !!bn);
    $('#anFt').onclick = () => { openPp(); const d = document.getElementById('ppDlg'); if (d) d.addEventListener('close', () => anProfil(uid), { once: true }); };
    $('#anBioS').onclick = async () => { const x = await anCall('anime_bio_simpan', { p_bio: $('#anBio').value }, true); if (x.error) return anToast(anErrTxt(x)); anToast('Bio tersimpan'); anProfil(uid); };
  }
  anLoverInit(r, saya, () => anProfil(uid));
  if (anPScroll) { const el = document.getElementById(anPScroll); anPScroll = ''; if (el) { if (el.tagName === 'DETAILS') el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
  if ($('#anFol')) $('#anFol').onclick = async () => { const x = await anCall('anime_ikut_toggle', { p_uid: u.uid }, true); if (x.error) return anToast(anErrTxt(x)); anProfil(uid); };
  $('#anPT').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; anPTab = b.dataset.t; $('#anPT').querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', t === b)); anPBody(u.uid, saya, me, uid); };
  anPBody(u.uid, saya, me, uid);
}
/* v319: History dikelompokkan per anime (satu kartu per anime, ketuk untuk melihat episode yang sudah ditonton) */
function anRiwayatHtml(l) {
  const g = new Map();
  for (const e of l) { const k = e.anime_id != null ? 'a' + e.anime_id : 't' + String(e.anime_judul || '').toLowerCase(); if (!g.has(k)) g.set(k, []); g.get(k).push(e); }
  const sub = e => `${anAgo(e.last_at)}${e.total_detik > 0 ? ' · ' + anMenit(e.total_detik) : ''}`;
  const satu = e => `<a class="an-epr" href="#anime/e/${e.id}">${anPosterHtml(e.poster, e.anime_judul)}<span><b>${esc(e.anime_judul)}</b><small>${anEpL(e.season, e.nomor)} · ${sub(e)}</small></span></a>`;
  return `<div class="an-eplist">${[...g.values()].map(a => {
    if (a.length === 1) return satu(a[0]);
    const tot = a.reduce((n, e) => n + (+e.total_detik || 0), 0), e0 = a[0];
    return `<details class="an-hg"><summary class="an-epr">${anPosterHtml(e0.poster, e0.anime_judul)}<span><b>${esc(e0.anime_judul)}</b><small>${a.length} episode · terakhir ${anEpL(e0.season, e0.nomor)} · ${anAgo(e0.last_at)}${tot > 0 ? ' · ' + anMenit(tot) : ''}</small></span></summary>
      <div class="an-hg-l">${a.map(e => `<a class="an-epm" href="#anime/e/${e.id}"><b>${anEpL(e.season, e.nomor)}</b><small>${sub(e)}</small></a>`).join('')}</div></details>`;
  }).join('')}</div>`;
}

/* v319 (khusus aplikasi): tab Unduhan = episode yang sudah diunduh ke Download/MochiLynFile/AnimeLynn, bisa diputar tanpa internet */
function anDlInfo(name) {
  const m = /^\[[^\]]*\]-(.+)-((?:S\d+ )?Ep [^-]+?)-\((\d+)p\)\.[a-z0-9]+$/i.exec(name);
  return m ? { anime: m[1], ep: m[2], q: m[3] + 'p' } : { anime: name.replace(/\.[a-z0-9]+$/i, ''), ep: '', q: '' };
}
async function anUnduhanBody(box) {
  const D = window.mochiDl;
  if (!D) { box.innerHTML = '<p class="note">Unduhan tersedia di aplikasi MochiLyn.</p>'; return; }
  if (D.buka) {   // v322: aplikasi punya layar Unduhan sendiri (thumbnail + pemutar portrait/landscape)
    box.innerHTML = '<div class="an-dlhome"><b>Pustaka Unduhan</b><p class="note">Semua episode yang sudah kamu unduh ada di layar Unduhan khusus: ada thumbnail, bisa ditonton tanpa internet, dan pemutarnya bisa portrait maupun landscape.</p><button type="button" class="btn" id="anDlBuka">Buka Unduhan</button></div>';
    $('#anDlBuka').onclick = () => D.buka();
    return;
  }
  box.innerHTML = '<p class="note">Memuat…</p>';
  let l = []; try { l = await D.list(); } catch (e) { l = []; }
  if (!$('#anPB') || anPTab !== 'unduhan') return;
  if (!l.length) { box.innerHTML = '<p class="note">Belum ada unduhan. Buka episode anime, tekan Download, lalu filenya muncul di sini (tersimpan di Download/MochiLynFile/AnimeLynn dan bisa ditonton tanpa internet).</p>'; return; }
  const g = new Map(), by = {};
  for (const x of l) { x.i = anDlInfo(x.name); by[x.id] = x; const k = x.i.anime.toLowerCase(); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
  const baris = x => `<div class="an-dlf" data-id="${esc(x.id)}"><span><b>${esc(x.i.ep || x.name)}</b><small>${x.i.q ? x.i.q + ' · ' : ''}${anMB(x.size)}${x.t ? ' · ' + anAgo(new Date(x.t * 1000).toISOString()) : ''}</small></span><span class="an-dlf-b"><button type="button" class="mini" data-pl="1">▶ Putar</button><button type="button" class="mini danger" data-dx="1">Hapus</button></span></div>`;
  box.innerHTML = `<p class="note">${l.length} file · tersimpan di perangkat ini (Download/MochiLynFile/AnimeLynn)</p>` + [...g.values()].map(a => `<details class="an-hg" open><summary class="an-hgs"><b>${esc(a[0].i.anime)}</b><small>${a.length} file</small></summary><div class="an-hg-l">${a.map(baris).join('')}</div></details>`).join('');
  box.onclick = async e => {
    const row = e.target.closest('.an-dlf'); if (!row) return; const x = by[row.dataset.id]; if (!x) return;
    if (e.target.closest('[data-pl]')) D.putar(x);
    else if (e.target.closest('[data-dx]')) { if (!(await konfirm('Hapus unduhan ini dari perangkat?'))) return; try { await D.hapus(x.id); } catch (er) { /* abaikan */ } anUnduhanBody(box); }
  };
}
async function anPBody(tuid, saya, me, uidArg) {
  const box = $('#anPB'); if (!box) return;
  const wire = () => box.querySelectorAll('[data-f]').forEach(b => b.onclick = async () => {
    const x = await anCall('anime_ikut_toggle', { p_uid: +b.dataset.f }, true); if (x.error) return anToast(anErrTxt(x));
    b.textContent = x.ikut ? 'Mengikuti' : 'Ikuti';
  });
  const paintUsers = (list, kosong) => { list = anArr(list).filter(Boolean); box.insertAdjacentHTML('beforeend', list.length ? `<div class="an-ul">${list.map(u => anUserRow(u, me)).join('')}</div>` : `<p class="note">${kosong}</p>`); loadPps(list.map(u => ({ uid: u.uid, pv: u.pv }))); wire(); };
  box.innerHTML = '';
  if (anPTab === 'reels') { if (typeof rlProfilGrid === 'function') rlProfilGrid(box, tuid); return; }
  if (anPTab === 'unduhan') { await anUnduhanBody(box); return; }
  if (anPTab === 'history') {
    box.innerHTML = '<p class="note">Memuat…</p>';
    const r = await anCall('anime_riwayat_list', {}, true); if (!$('#anPB') || anPTab !== 'history') return;
    const l = anArr(r.list);
    box.innerHTML = r.error ? `<p class="note">${esc(anErrTxt(r))}</p>` : (l.length ? `${anRiwayatHtml(l)}<button type="button" class="mini danger" id="anRH">Hapus riwayat</button>` : '<p class="note">Belum ada riwayat tontonan.</p>');
    if ($('#anRH')) $('#anRH').onclick = async () => { if (!(await konfirm('Hapus semua riwayat tontonan? (Level tidak berkurang)'))) return; const x = await anCall('anime_riwayat_hapus', {}, true); if (x.error) return anToast(anErrTxt(x)); anPBody(tuid, saya, me, uidArg); };
  } else if (anPTab === 'cari') {
    box.innerHTML = `<form class="an-search" id="anPF"><input id="anPI" type="search" placeholder="Cari username atau ID (#5)…" maxlength="20" autocomplete="off" value="${esc(anPQ)}"><button class="btn">Cari</button></form><div id="anPR"></div>`;
    const go = async () => { const q = $('#anPI').value.trim(); anPQ = q; const out = $('#anPR'); out.innerHTML = '<p class="note">Mencari…</p>'; const r = await anCall('anime_cari_user', { p_q: await idUser(q) }, true); if (!$('#anPR')) return; out.innerHTML = ''; const l = anArr(r.list).filter(Boolean); out.innerHTML = l.length ? `<div class="an-ul">${l.map(u => anUserRow(u, me)).join('')}</div>` : idKosong(q); loadPps(l.map(u => ({ uid: u.uid, pv: u.pv }))); box.querySelectorAll('[data-f]').forEach(b => b.onclick = async () => { const x = await anCall('anime_ikut_toggle', { p_uid: +b.dataset.f }, true); if (x.error) return anToast(anErrTxt(x)); b.textContent = x.ikut ? 'Mengikuti' : 'Ikuti'; }); };
    $('#anPF').onsubmit = e => { e.preventDefault(); go(); }; if (anPQ) go();
  } else {
    box.innerHTML = '<p class="note">Memuat…</p>';
    const r = await anCall('anime_ikut_list', { p_uid: tuid, p_jenis: anPTab }, true); if (!$('#anPB')) return; box.innerHTML = '';
    if (r.error) box.innerHTML = `<p class="note">${esc(anErrTxt(r))}</p>`;
    else paintUsers(r.list, anPTab === 'teman' ? 'Belum ada teman. Teman = saling mengikuti.' : 'Belum ada.');
  }
}

/* ---------- Ikon tampilan (tanpa emoji) + Panel Owner: Level & Logo ---------- */
const AN_SVG = {
  reels: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M3.5 9h17M9 3.5l3 5.5M15 3.5l3 5.5"/><path d="M10.5 12.5l4 2.5-4 2.5z"/>',
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  nobar: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M10 9l5 3-5 3z"/><path d="M8 20h8"/>',
  profil: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  lover: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'
};
const AN_IKON_LABEL = { home: 'Menu Home', chat: 'Menu Chat', nobar: 'Menu Nobar', profil: 'Menu Profil', lover: 'Lover', mic: 'Voice chat' };
let anIkonMap = {}, anIkonTried = false;
const anIcon = k => /^(data:image\/|https:\/\/)/.test(anIkonMap[k] || '') ? `<img class="an-ic" src="${esc(anIkonMap[k])}" alt="">` : `<svg class="an-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${AN_SVG[k] || ''}</svg>`;
async function anIkonLoad(force) {
  if (anIkonTried && !force) return; anIkonTried = true;
  const r = await anCall('anime_ikon_list'); if (r && r.ikon && !r.error) { anIkonMap = r.ikon; anNavBuild(); }
}
async function anImgKompres(file, size) { // gambar -> PNG kotak (transparan tetap), maks 20 KB
  const url = URL.createObjectURL(file);
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('gambar')); i.src = url; });
  URL.revokeObjectURL(url);
  const MAX = 20 * 1024; let sz = size;
  for (let k = 0; k < 9; k++) {
    const c = document.createElement('canvas'); c.width = c.height = sz;
    const sc = sz / Math.max(im.width, im.height), w = im.width * sc, h = im.height * sc;
    c.getContext('2d').drawImage(im, (sz - w) / 2, (sz - h) / 2, w, h);
    const b = await new Promise(ok => c.toBlob(ok, 'image/png'));
    if (b && b.size <= MAX) return await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); });
    sz = Math.round(sz * 0.8);
  }
  throw new Error('besar');
}
async function anOwnerRole() {
  const back = '<a class="back" href="#anime/owner">Panel Owner</a>';
  if (!isOwner()) { app.innerHTML = `<div class="ani">${back}<section class="notice"><h2>Level & Logo</h2><p>Khusus Owner. Login Owner dulu.</p></section></div>`; return; }
  const [r, ik] = await Promise.all([anCall('anime_role_list'), anCall('anime_ikon_list')]); if (location.hash !== '#anime/owner/role') return;
  if (r.error) { app.innerHTML = `<div class="ani">${back}<section class="notice"><p>${esc(anErrTxt(r))}</p></section></div>`; return; }
  if (ik && ik.ikon) anIkonMap = ik.ikon;
  const rows = anArr(r.role), ctl = '<span class="row"><input type="file" class="an-lf" accept="image/*"><button type="button" class="mini" data-a="s">Simpan</button><button type="button" class="mini" data-a="r">Bawaan</button></span>';
  app.innerHTML = `<div class="ani">${back}<h1>Level & Logo</h1>
    <section class="notice"><h2>Kecepatan level</h2><p class="hint">Detik menonton untuk naik 1 level (bawaan 60 = 1 menit).</p>
      <div class="row"><input id="anPer" type="number" min="10" max="86400" value="${+r.per}"><button type="button" class="btn" id="anPerS">Simpan</button></div></section>
    <section class="notice"><h2>Hadiah Saldo Mochi</h2><p class="hint">Tiap naik 1 level, pemain dapat Saldo Mochi = dasar (role Tanah) + tambahan tiap naik role. Isi dalam rupiah (6 = 0,006k). Isi 0 untuk mematikan.</p>
      <div class="an-2b"><label class="fld">Dasar di role Tanah (Rp)<input id="anSd" type="number" min="0" max="100000" value="${+r.saldo_dasar}"></label><label class="fld">Tambah tiap naik role (Rp)<input id="anSt" type="number" min="0" max="10000" value="${+r.saldo_tambah}"></label></div>
      <p class="hint" id="anSdPv"></p><div class="row"><button type="button" class="btn" id="anSdS">Simpan</button></div></section>
    <h2 class="an-h2">Logo level</h2>
    <div class="an-ol">${rows.map(x => `<div class="an-or" data-k="r${x.urut}"><span><b>${anLogo(x.logo, x.nama)} ${esc(x.nama)}</b><small>lvl ${x.lvl_min}${x.lvl_max ? '–' + x.lvl_max : '+'}${x.urut === 9 ? ' (Owner)' : ''}</small></span>${ctl}</div>`).join('')}</div>
    <h2 class="an-h2">Ikon tampilan</h2>
    <div class="an-ol">${Object.keys(AN_IKON_LABEL).map(k => `<div class="an-or" data-k="${k}"><span><b>${anIcon(k)} ${AN_IKON_LABEL[k]}</b></span>${ctl}</div>`).join('')}</div>
    <p class="note">Pilih gambar lalu Simpan. Gambar otomatis dikecilkan dan dikompres maksimal 20 KB (PNG, transparan tetap). Tombol Bawaan = kembali ke tampilan standar (tanpa emoji).</p></div>`;
  const sdK = n => (n / 1000).toString().replace('.', ',') + 'k';
  const sdPv = () => { const d = +$('#anSd').value || 0, t = +$('#anSt').value || 0; $('#anSdPv').textContent = 'Per level: ' + rows.filter(x => x.urut < 9).map(x => x.nama + ' ' + sdK(d + (x.urut - 1) * t)).join(' · '); };
  $('#anSd').oninput = $('#anSt').oninput = sdPv; sdPv();
  $('#anSdS').onclick = async () => { const x = await anCall('anime_owner_saldo_simpan', { p_dasar: Math.round(+$('#anSd').value), p_tambah: Math.round(+$('#anSt').value) }); anToast(x.error ? anErrTxt(x) : 'Tersimpan'); };
  $('#anPerS').onclick = async () => { const x = await anCall('anime_owner_per_simpan', { p_detik: +$('#anPer').value }); anToast(x.error ? anErrTxt(x) : 'Tersimpan'); };
  app.querySelectorAll('.an-ol').forEach(box => box.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const row = b.closest('.an-or'), k = row.dataset.k, isRole = /^r\d+$/.test(k); let data = '';
    if (b.dataset.a === 's') {
      const f = row.querySelector('.an-lf').files[0]; if (!f) return anToast('Pilih gambar dulu');
      try { data = await anImgKompres(f, isRole ? 96 : 128); } catch (er) { return anToast(er.message === 'besar' ? 'Gambar terlalu rumit untuk 20 KB' : 'Gambar tidak bisa dibaca'); }
    }
    const x = isRole ? await anCall('anime_owner_role_simpan', { p_urut: +k.slice(1), p_logo: data }) : await anCall('anime_owner_ikon_simpan', { p_kunci: k, p_gambar: data });
    if (x.error) return anToast(anErrTxt(x));
    anToast('Tersimpan'); if (!isRole) await anIkonLoad(true); anOwnerRole();
  });
}

/* ---------- Lover (1 pasang) ---------- */
const AN_LV_INFO = '<small class="note">Punya Lover: level +25% lebih cepat. Nobar bareng Lover di room: +42%. Hanya 1 pasang, baru bisa dilepas setelah 7 hari. Level Lover naik tiap 7 hari bersama; dilepas = mulai lagi dari awal.</small>';
function anLoverHtml(r, saya, me) {
  const L = r.lover;
  if (L) {
    const sisaHari = 7 - (L.hari % 7);
    return `<h2>${anIcon('lover')} Lover</h2><div class="an-ul">${anUserRow(L.pasangan, null)}</div>
      <p><b>Lover lvl ${L.lvl}</b> · ${L.hari} hari bersama · naik ke lvl ${L.lvl + 1} dalam ${sisaHari} hari</p>
      ${saya ? (L.bisa_lepas ? '<button type="button" class="mini danger" id="anLvX">Lepas Lover</button>' : `<small class="note">Baru bisa dilepas dalam ${Math.ceil(L.sisa / 86400)} hari.</small>`) : ''}${AN_LV_INFO}`;
  }
  if (saya) return r.u.uid === 0 ? `<h2>${anIcon('lover')} Lover</h2><p class="note">Owner tidak bisa punya Lover.</p>` : `<h2>${anIcon('lover')} Lover</h2><p class="note">Belum punya Lover. Buka profil seseorang lalu tekan “Ajak jadi Lover”.</p><div id="anLvR"></div>${AN_LV_INFO}`;
  return `<h2>${anIcon('lover')} Lover</h2><p class="note">Belum punya Lover.</p>${me != null && me !== 0 && r.u.uid > 0 ? `<button type="button" class="btn" id="anLvA">${anIcon('lover')} Ajak jadi Lover</button>` : ''}`;
}
async function anLoverInit(r, saya, reload) {
  const call = async (fn, body, ok) => { const x = await anCall(fn, body, true); if (x.error) return anToast(anErrTxt(x)); if (ok) anToast(ok); reload(); };
  if ($('#anLvX')) $('#anLvX').onclick = async () => { if ((await konfirm('Lepas Lover? Level Lover akan mulai dari awal kalau kalian bersama lagi.'))) call('anime_lover_lepas', {}, 'Lover dilepas'); };
  if ($('#anLvA')) $('#anLvA').onclick = async () => { const x = await anCall('anime_lover_minta', { p_uid: r.u.uid }, true); anToast(x.error ? anErrTxt(x) : 'Permintaan Lover terkirim'); };
  if (saya && !r.lover && r.u.uid !== 0 && $('#anLvR')) {
    const s = await anCall('anime_lover_status', {}, true); const box = $('#anLvR'); if (!box || s.error) return;
    const masuk = anArr(s.masuk).map(x => x.u).filter(Boolean);
    box.innerHTML = masuk.map(u => `<div class="an-ur"><span class="an-ur-l">${avaHtml(u.uid, anUName(u))}<span>${nameHtml(anUName(u), u.role)}<small>ingin jadi Lovermu</small></span></span><span class="row"><button type="button" class="mini" data-ok="${u.uid}">Terima</button><button type="button" class="mini danger" data-no="${u.uid}">Tolak</button></span></div>`).join('')
      + (s.keluar ? `<p class="note">Menunggu jawaban ${esc(anUName(s.keluar))}. <button type="button" class="mini" id="anLvB">Batalkan</button></p>` : '');
    loadPps(masuk.map(u => ({ uid: u.uid, pv: u.pv })));
    box.onclick = e => {
      const o = e.target.closest('[data-ok]'), n = e.target.closest('[data-no]');
      if (o) call('anime_lover_balas', { p_dari: +o.dataset.ok, p_terima: true }, 'Kalian sekarang Lover');
      else if (n) call('anime_lover_balas', { p_dari: +n.dataset.no, p_terima: false }, 'Ditolak');
      else if (e.target.closest('#anLvB')) call('anime_lover_batal', {}, 'Dibatalkan');
    };
  }
}

/* ---------- v73: layar penuh AnimeLynn + menu bawah untuk HP ---------- */
function anFullSync() {
  const h = location.hash, on = /^#anime(\/|$)/.test(h), cl = document.body.classList;
  const mg = /^#manga(\/|$)/.test(h); cl.toggle('an-reels', on && /^#anime\/reels(\/|$)/.test(h)); cl.toggle('an-full', on || mg); cl.toggle('an-player', on && /^#anime\/e\/\d+$/.test(h));
  if (!on && !mg) cl.remove('an-chatfs'); else if (on) anIkonLoad();
  const nav = document.getElementById('anNav'); if (!nav) return;
  const cur = /^#anime\/reels(\/|$)/.test(h) ? 'reels' : h === '#anime/room' ? 'room' : /^#anime\/u/.test(h) ? 'u' : h === '#anime' || h === '#anime/' ? (anTab === 'chat' ? 'chat' : 'home') : '';
  nav.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-current', String(b.dataset.n === cur)));
}
const AN_NAV = [['home', 'home', 'Home'], ['chat', 'chat', 'Chat'], ['reels', 'reels', 'Reels'], ['room', 'nobar', 'Nobar'], ['u', 'profil', 'Profil']];
function anNavBuild() {
  const nav = document.getElementById('anNav'); if (!nav) return;
  nav.innerHTML = AN_NAV.map(([n, ic, lb]) => `<button type="button" data-n="${n}">${anIcon(ic)}<span>${lb}</span></button>`).join('');
  anFullSync();
}
(function anNavInit() {
  const nav = document.createElement('nav'); nav.id = 'anNav'; nav.className = 'an-nav'; nav.setAttribute('aria-label', 'Menu AnimeLynn');
  document.body.appendChild(nav); anNavBuild();
  nav.onclick = e => {
    const b = e.target.closest('[data-n]'); if (!b) return; const n = b.dataset.n;
    if (n === 'reels') { location.hash = '#anime/reels'; return; }
    if (n === 'room') { location.hash = '#anime/room'; return; }
    if (n === 'u') { location.hash = '#anime/u'; return; }
    anTab = n; anQuery = '';
    if (location.hash === '#anime' && document.getElementById('anBody')) { anBody(); window.scrollTo(0, 0); anFullSync(); } else location.hash = '#anime';
  };
  window.addEventListener('hashchange', anFullSync); anFullSync();
})();

/* ---------- v75: tombol garis tiga (kanan atas) + menu slide ---------- */
function anDrawerClose() { const d = document.getElementById('anDw'); if (!d) return; d.classList.remove('open'); document.getElementById('anDwBg').classList.remove('open'); }
function anDrawerOpen() {
  const d = document.getElementById('anDw'), owner = isOwner(), li = anLogged();
  const A = (href, ic, t, sub) => `<a href="${href}" class="it${sub ? ' sub' : ''}">${ic ? anIcon(ic) : '<span class="an-ic"></span>'}<span>${t}</span></a>`;
  const B = (attr, ic, t, sub) => `<button type="button" class="it${sub ? ' sub' : ''}" ${attr}>${ic ? anIcon(ic) : '<span class="an-ic"></span>'}<span>${t}</span></button>`;
  document.getElementById('anDwB').innerHTML = `
    ${B('data-tab="home"', 'home', 'Home')}${B('data-tab="chat"', 'chat', 'Chat Global')}${B('data-tab="favorit"', '', 'Favorit')}
    <div class="an-dw-t">Akun</div>
    ${li ? '' : B('data-login="1"', 'profil', 'Masuk')}
    ${B('data-p="history"', 'profil', 'Profil saya')}${B('data-p="history"', '', 'History', 1)}${B('data-p="pengikut"', '', 'Pengikut', 1)}${B('data-p="mengikuti"', '', 'Mengikuti', 1)}${B('data-p="teman"', '', 'Teman', 1)}${B('data-p="cari"', '', 'Cari pengguna', 1)}
    ${B('data-sc="anLv"', 'lover', 'Lover')}${B('data-sc="anEd"', '', 'Edit profil: foto &amp; bio', 1)}${B('data-sc="anBnr"', '', 'Banner profil', 1)}
    <div class="an-dw-t">Nonton bareng</div>
    ${A('#anime/room', 'nobar', 'Nobar (gabung / daftar room)')}
    <div class="an-dw-t">Tampilan</div>
    <div class="it">${anTemaHtml()}</div>
    ${owner ? `<div class="an-dw-t">Owner</div>${A('#anime/owner', '', 'Panel Owner')}${A('#anime/owner/role', '', 'Level &amp; Logo, ikon')}${A('#anime/owner/storage', '', 'Storage Supabase')}` : ''}
    <div class="an-dw-t">Lainnya</div>
    ${A('#', '', 'Menu utama website')}`;
  d.classList.add('open'); document.getElementById('anDwBg').classList.add('open');
}
(function anDrawerInit() {
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'anMenuBtn'; btn.className = 'an-menu-btn'; btn.setAttribute('aria-label', 'Menu');
  btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  const bg = document.createElement('div'); bg.id = 'anDwBg'; bg.className = 'an-dw-bg';
  const d = document.createElement('aside'); d.id = 'anDw'; d.className = 'an-dw'; d.setAttribute('aria-label', 'Menu AnimeLynn');
  d.innerHTML = '<div class="an-dw-h"><b>Menu AnimeLynn</b><button type="button" id="anDwX" aria-label="Tutup"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="an-dw-b" id="anDwB"></div>';
  document.body.append(btn, bg, d);
  btn.onclick = anDrawerOpen; bg.onclick = anDrawerClose; document.getElementById('anDwX').onclick = anDrawerClose;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') anDrawerClose(); });
  window.addEventListener('hashchange', anDrawerClose);
  d.onclick = e => {
    if (e.target.closest('.an-tema')) return;                       // ganti tema: menu tetap terbuka
    const t = e.target.closest('[data-tab]'), p = e.target.closest('[data-p]'), s = e.target.closest('[data-sc]'), lg = e.target.closest('[data-login]');
    if (e.target.closest('a[href]')) { anDrawerClose(); return; }
    if (lg) { anDrawerClose(); anLogin(); return; }
    if (t) { anTab = t.dataset.tab; anQuery = ''; anDrawerClose(); if (location.hash === '#anime' && document.getElementById('anBody')) { anBody(); window.scrollTo(0, 0); anFullSync(); } else location.hash = '#anime'; return; }
    if (p || s) { if (p) anPTab = p.dataset.p; else anPScroll = s.dataset.sc; anDrawerClose(); if (location.hash === '#anime/u') anProfil(null); else location.hash = '#anime/u'; }
  };
})();
