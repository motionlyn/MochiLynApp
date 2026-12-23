/* MANGALYN (v83): tempat baca manga/manhwa/manhua. Tampilan & fitur mirip AnimeLynn, tapi LEVEL TERPISAH dan "pemutar" diganti PEMBACA (mode Scroll atau Slide).
   Alamat: #manga (home), #manga/m/<id> (detail), #manga/c/<id> (pembaca), #manga/u (profil saya), #manga/u/<uid>, #manga/owner, #manga/owner/<id>, #manga/owner/level.
   SQL: manga-setup.sql (jalankan SETELAH semua SQL AnimeLynn).
   Memakai dari animelyn.js / anprofil.js / app.js: $, app, esc, anCall, anErrTxt, anToast, anLogged, anLogin, anArr, anNo, anAgo, anU, anPosterHtml, anIc, anLvlHtml, anLvlTag,
   anUName, anMenit, anBannerSrc, anDriveId, AN_ERR, AN_HARI, AN_HARI_S, anHariIni, anVal, AN_KEY, nameHtml, avaHtml, loadPps, fmtText, fmtTime, mentionsMe,
   isOwner, chat, refreshMe, openPp, OWNER_NAME. */
'use strict';

const MN_ERR = 'MangaLynn belum aktif. Jalankan manga-setup.sql di Supabase (setelah semua SQL AnimeLynn).';
const mnErr = r => r && r.error === 'belum_aktif' ? MN_ERR : anErrTxt(r);
const mnChL = n => 'Ch ' + anNo(n);
const mnBack = '<a class="back" href="#manga">MangaLynn</a>';
const mnLs = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const mnLsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } };

/* ---------- Lanjut baca (lokal untuk tamu, server untuk akun) ---------- */
const mnLtKey = () => 'manga_lt_' + (isOwner() ? 'owner' : chat ? chat.username : 'tamu');
const mnLtGet = () => { try { return JSON.parse(localStorage.getItem(mnLtKey()) || '[]'); } catch (e) { return []; } };
function mnLtPut(rec) {
  try {
    const a = mnLtGet().filter(x => x.id !== rec.id);
    if (!(rec.total > 0 && rec.hal >= rec.total)) a.unshift(rec);
    localStorage.setItem(mnLtKey(), JSON.stringify(a.slice(0, 20)));
  } catch (e) { /* abaikan */ }
}
async function mnLanjut() {
  if (anLogged()) { const r = await anCall('manga_lanjut', {}, true); if (r && Array.isArray(r.list)) return r.list; }
  return mnLtGet();
}

/* ---------- Kartu ---------- */
const mnM = a => a.status === 'ongoing' && a.hari ? 'Rilis ' + AN_HARI_S[a.hari] : (+a.jml_ch || 0) + ' chapter';
const mnCard = a => `<a class="an-card" href="#manga/m/${a.id}">${anPosterHtml(a.poster, a.judul, a.ch_terakhir != null ? mnChL(a.ch_terakhir) : '', a.status)}<b class="an-t">${esc(a.judul)}</b><span class="an-m">${esc(mnM(a))}</span></a>`;
const mnLtCard = x => {
  const pct = x.total > 0 ? Math.min(100, Math.round(x.hal / x.total * 100)) : 0;
  return `<a class="an-card" href="#manga/c/${x.id}">${anPosterHtml(x.poster, x.manga_judul, mnChL(x.nomor))}<span class="an-bar"><span style="width:${pct}%"></span></span><b class="an-t">${esc(x.manga_judul)}</b><span class="an-m">Lanjut hal ${x.hal}${x.total ? '/' + x.total : ''}</span></a>`;
};
const mnGrid = (l, kosong) => anArr(l).length ? `<div class="an-grid">${l.map(mnCard).join('')}</div>` : `<p class="note">${kosong || 'Belum ada manga.'}</p>`;
const mnRow = (href, poster, judul, sub) => `<a class="an-epr" href="${href}">${anPosterHtml(poster, judul)}<span><b>${esc(judul)}</b><small>${sub}</small></span></a>`;

/* ---------- Tampilan umum: kelas body, nav bawah ---------- */
const MN_NAV = [['home', 'home', 'Home'], ['chat', 'chat', 'Chat'], ['favorit', 'lover', 'Favorit'], ['u', 'profil', 'Profil']];
let mnTab = 'home', mnQuery = '', mnGenre = '', mnTok = 0, mnHari = 0, mnPTab = 'history', mnPQ = '';
const mnCh = { ch: +mnLs('manga_ch', '1') === 2 ? 2 : 1, last: 0, reply: null };
let mnChTimer = 0, mnChLoop = 0;
const mnChatStop = () => { mnChLoop++; clearTimeout(mnChTimer); document.body.classList.remove('an-chatfs'); };

function mnSync() {
  const h = location.hash, on = /^#manga(\/|$)/.test(h), cl = document.body.classList;
  cl.toggle('mn-on', on); if (on) cl.add('an-full');
  cl.toggle('mn-reader', on && /^#manga\/c\/\d+$/.test(h));
  if (on) cl.remove('an-player');
  const nav = document.getElementById('mnNav'); if (!nav) return;
  const cur = /^#manga\/u/.test(h) ? 'u' : h === '#manga' || h === '#manga/' ? (mnTab === 'chat' ? 'chat' : mnTab === 'favorit' ? 'favorit' : 'home') : '';
  nav.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-current', String(b.dataset.n === cur)));
}
(function mnNavInit() {
  const nav = document.createElement('nav'); nav.id = 'mnNav'; nav.className = 'an-nav'; nav.setAttribute('aria-label', 'Menu MangaLynn');
  nav.innerHTML = MN_NAV.map(([n, ic, lb]) => `<button type="button" data-n="${n}">${anIcon(ic)}<span>${lb}</span></button>`).join('');
  document.body.appendChild(nav);
  nav.onclick = e => {
    const b = e.target.closest('[data-n]'); if (!b) return; const n = b.dataset.n;
    if (n === 'u') { location.hash = '#manga/u'; return; }
    mnTab = n; mnQuery = '';
    if (location.hash === '#manga' && document.getElementById('mnBody')) { mnBody(); window.scrollTo(0, 0); mnSync(); } else location.hash = '#manga';
  };
  window.addEventListener('hashchange', mnSync); mnSync();
})();

/* ---------- Router ---------- */
async function viewManga(h) {
  mnStop(); mnChatStop(); mnSync();
  document.title = 'MangaLynn';
  if (chat && !chat.uid && !isOwner()) { try { await refreshMe(); } catch (e) { /* abaikan */ } }
  if (location.hash !== h) return;
  const m = h.match(/^#manga\/(m|c|owner|u)(?:\/(\d+|level))?$/), num = m && /^\d+$/.test(m[2] || '');
  if (m && m[1] === 'm' && num) return mnDetail(+m[2]);
  if (m && m[1] === 'c' && num) return mnReader(+m[2]);
  if (m && m[1] === 'u') return mnProfil(num ? +m[2] : null);
  if (m && m[1] === 'owner') return m[2] === 'level' ? mnOwnerLevel() : mnOwner(num ? +m[2] : 0);
  return mnHome();
}

/* ---------- Home ---------- */
const MN_TABS = [['home', 'Home'], ['jadwal', 'Jadwal'], ['genre', 'Genre'], ['ongoing', 'On-going'], ['tamat', 'Tamat'], ['terbaru', 'Terbaru'], ['populer', 'Populer'], ['favorit', 'Favorit'], ['chat', 'Chat']];
function mnHome() {
  app.innerHTML = `<div class="ani"><a class="back" href="#">Menu utama</a>
    <div class="an-head"><h1 class="an-logo">MangaLynn</h1><span class="row"><a class="mini" href="#anime">AnimeLynn</a>${isOwner() ? '<a class="mini" href="#manga/owner">Panel Owner</a>' : ''}</span></div>
    <form class="an-search" id="mnSf"><input id="mnSi" type="search" placeholder="Cari judul manga…" maxlength="60" autocomplete="off" value="${esc(mnQuery)}"><button class="btn">Cari</button></form>
    <div class="tabs an-tabs" id="mnTabs" role="tablist"></div><div id="mnBody"></div></div>`;
  $('#mnSf').onsubmit = e => { e.preventDefault(); mnQuery = $('#mnSi').value.trim(); mnBody(); };
  $('#mnSi').oninput = () => { if (!$('#mnSi').value.trim() && mnQuery) { mnQuery = ''; mnBody(); } };
  $('#mnTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; mnTab = b.dataset.t; mnQuery = ''; $('#mnSi').value = ''; mnBody(); };
  $('#mnBody').onclick = e => {
    const go = e.target.closest('[data-go]'); if (go) { mnTab = go.dataset.go; if (go.dataset.ch) mnCh.ch = +go.dataset.ch; mnBody(); window.scrollTo(0, 0); return; }
    const dy = e.target.closest('[data-d]'); if (dy) { mnHari = +dy.dataset.d; mnBody(); return; }
    const g = e.target.closest('[data-g]'); if (g) { mnGenre = g.dataset.g; mnBody(); return; }
    if (e.target.closest('[data-login]')) anLogin();
  };
  mnBody();
}
function mnTabsPaint() {
  const t = $('#mnTabs'); if (!t) return;
  const ks = typeof window.kzSub === 'function' ? window.kzSub('manga') : [];
  t.innerHTML = MN_TABS.map(([k, n]) => `<button type="button" class="tab" role="tab" data-t="${k}" aria-selected="${!mnQuery && mnTab === k}">${n}</button>`).join('')
    + ks.map(x => `<button type="button" class="tab" role="tab" data-t="k:${esc(x.slug)}" aria-selected="${!mnQuery && mnTab === 'k:' + x.slug}">${esc(x.ikon)} ${esc(x.nama)}</button>`).join('');
}
async function mnBody() {
  const tok = ++mnTok, box = $('#mnBody'); if (!box) return;
  mnChatStop(); mnTabsPaint(); mnSync();
  box.innerHTML = '<p class="note">Memuat…</p>';
  const done = html => { if (tok === mnTok && $('#mnBody')) $('#mnBody').innerHTML = html; };
  const fail = r => done(`<section class="notice"><p>${esc(mnErr(r))}</p></section>`);
  const own = isOwner() ? ' Tambahkan lewat Panel Owner.' : '';
  if (!mnQuery && String(mnTab).slice(0, 2) === 'k:') return window.kzSubBody(mnTab.slice(2)).then(done, () => fail('Tab tidak bisa dimuat.'));

  if (mnQuery) {
    const r = await anCall('manga_list', { p_q: mnQuery, p_urut: 'abjad', p_limit: 60 });
    return Array.isArray(r) ? done(`<h2 class="an-h2">Hasil “${esc(mnQuery)}”</h2>` + mnGrid(r, 'Tidak ada manga dengan judul itu.')) : fail(r);
  }
  if (mnTab === 'home') {
    const [lt, baru, pop, on, tm] = await Promise.all([mnLanjut(),
      anCall('manga_list', { p_urut: 'terbaru', p_limit: 12 }), anCall('manga_list', { p_urut: 'populer', p_limit: 12 }),
      anCall('manga_list', { p_status: 'ongoing', p_urut: 'terbaru', p_limit: 200 }), anCall('manga_list', { p_status: 'tamat', p_urut: 'terbaru', p_limit: 12 })]);
    if (!Array.isArray(baru)) return fail(baru);
    if (!baru.length) return done(`<section class="notice"><h2>Belum ada manga</h2><p>Katalog masih kosong.${own}</p></section>`);
    const hero = anArr(pop)[0] || baru[0], hp = anPoster(hero.poster);
    const hi = anArr(on).filter(a => a.hari === anHariIni());
    const sec = (judul, l, go) => l.length ? `<section class="an-sec"><div class="an-sec-h"><h2>${judul}</h2><button type="button" class="mini" data-go="${go}">Semua</button></div><div class="an-row">${l.map(mnCard).join('')}</div></section>` : '';
    return done(`<a class="an-hero" href="#manga/m/${hero.id}">${hp ? `<img class="an-pi" src="${anU(hp)}" alt="" decoding="async" fetchpriority="high">` : ''}<span class="an-hero-t"><small>${hero.ch_terakhir != null ? mnChL(hero.ch_terakhir) + ' · ' : ''}${hero.status === 'tamat' ? 'Tamat' : 'On-going'}</small><strong>${esc(hero.judul)}</strong><span>${esc((hero.genre || []).slice(0, 3).join(' · '))}</span></span></a>`
      + `<section class="an-chatban"><span><b>Chat Global MangaLynn</b><small>Ngobrol bareng sesama pembaca</small></span><span class="row"><button type="button" class="mini" data-go="chat" data-ch="1">Channel 1</button><button type="button" class="mini" data-go="chat" data-ch="2">Channel 2</button></span></section>`
      + (anArr(lt).length ? `<section class="an-sec"><div class="an-sec-h"><h2>Lanjut baca</h2></div><div class="an-row">${anArr(lt).map(mnLtCard).join('')}</div></section>` : '')
      + sec('Rilis hari ini', hi, 'jadwal') + sec('Terbaru', baru, 'terbaru') + sec('Populer', anArr(pop), 'populer') + sec('On-going', anArr(on).slice(0, 12), 'ongoing') + sec('Tamat', anArr(tm), 'tamat'));
  }
  if (mnTab === 'jadwal') {
    const l = await anCall('manga_list', { p_status: 'ongoing', p_urut: 'abjad', p_limit: 200 }); if (!Array.isArray(l)) return fail(l);
    const today = anHariIni(); if (!mnHari) mnHari = today;
    const by = d => l.filter(a => a.hari === d), none = l.filter(a => !a.hari);
    const row = a => mnRow(`#manga/m/${a.id}`, a.poster, a.judul, a.ch_terakhir != null ? 'Terbaru ' + mnChL(a.ch_terakhir) : 'Belum ada chapter');
    const chips = `<div class="an-chips an-days">${[1, 2, 3, 4, 5, 6, 7].map(d => `<button type="button" class="an-chip" data-d="${d}" aria-pressed="${mnHari === d}">${AN_HARI_S[d]}${d === today ? ' •' : ''} <small>${by(d).length}</small></button>`).join('')}</div>`;
    const cur = by(mnHari);
    return done(`<h2 class="an-h2">Jadwal rilis · ${AN_HARI[mnHari]}${mnHari === today ? ' (hari ini)' : ''}</h2>${chips}`
      + (cur.length ? `<div class="an-eplist">${cur.map(row).join('')}</div>` : `<p class="note">Belum ada manga yang rilis hari ${AN_HARI[mnHari]}.${isOwner() ? ' Atur di Panel Owner.' : ''}</p>`)
      + (none.length ? `<details class="an-none"><summary>On-going tanpa jadwal (${none.length})</summary><div class="an-eplist">${none.map(row).join('')}</div></details>` : ''));
  }
  if (mnTab === 'chat') return mnChatView();
  if (mnTab === 'genre') {
    const gl = await anCall('manga_genre'); if (!Array.isArray(gl)) return fail(gl);
    if (!gl.length) return done('<p class="note">Belum ada genre.</p>');
    if (mnGenre && !gl.some(x => x.genre === mnGenre)) mnGenre = '';
    const chips = `<div class="an-chips">${gl.map(x => `<button type="button" class="an-chip" data-g="${esc(x.genre)}" aria-pressed="${mnGenre === x.genre}">${esc(x.genre)} <small>${x.jml}</small></button>`).join('')}</div>`;
    if (!mnGenre) return done(chips + '<p class="note">Pilih genre di atas.</p>');
    const r = await anCall('manga_list', { p_genre: mnGenre, p_urut: 'terbaru', p_limit: 100 });
    return Array.isArray(r) ? done(chips + mnGrid(r)) : fail(r);
  }
  if (mnTab === 'favorit') {
    if (!anLogged()) return done('<section class="notice"><h2>Favorit</h2><p>Masuk akun chat dulu supaya favoritmu tersimpan.</p><button type="button" class="btn" data-login="1">Masuk</button></section>');
    const r = await anCall('manga_fav_list', {}, true); if (r.error) return fail(r);
    const chs = anArr(r.ch);
    return done(`<h2 class="an-h2">Manga favorit</h2>${mnGrid(r.manga, 'Belum ada. Tekan Favorit di halaman manga.')}`
      + `<h2 class="an-h2">Chapter favorit</h2>` + (chs.length ? `<div class="an-eplist">${chs.map(e => mnRow(`#manga/c/${e.id}`, e.poster, e.manga_judul, mnChL(e.nomor) + (e.judul ? ' · ' + esc(e.judul) : ''))).join('')}</div>` : '<p class="note">Belum ada. Tekan bintang di pembaca.</p>'));
  }
  const q = { ongoing: { p_status: 'ongoing', p_urut: 'terbaru' }, tamat: { p_status: 'tamat', p_urut: 'terbaru' }, terbaru: { p_urut: 'terbaru' }, populer: { p_urut: 'populer' } }[mnTab] || { p_urut: 'terbaru' };
  const r = await anCall('manga_list', Object.assign({ p_limit: 100 }, q));
  return Array.isArray(r) ? done(mnGrid(r)) : fail(r);
}

/* ---------- Komentar (p_ch null = halaman manga, terisi = chapter itu) ---------- */
async function mnKomen(box, mid, chId) {
  box.innerHTML = `<form class="an-kf" autocomplete="off"><input maxlength="500" placeholder="${anLogged() ? 'Tulis komentar…' : 'Masuk dulu untuk komentar'}" aria-label="Komentar"><button class="btn">Kirim</button></form><p class="err" role="alert"></p><div class="an-kl"><p class="note">Memuat komentar…</p></div>`;
  const f = box.querySelector('form'), inp = f.querySelector('input'), err = box.querySelector('.err'), list = box.querySelector('.an-kl');
  const mine = c => isOwner() || (chat && c.uid > 0 && c.uid === chat.uid);
  const load = async () => {
    const r = await anCall('manga_komen_baca', { p_id: mid, p_ch: chId || null });
    if (!Array.isArray(r)) { list.innerHTML = `<p class="note">${esc(mnErr(r))}</p>`; return; }
    list.innerHTML = r.length ? r.map(c => `<div class="an-k"><div class="an-k-a">${avaHtml(c.uid, c.username)}</div><div class="an-k-b"><div class="an-k-h"><a class="an-ul-n" href="#manga/u/${c.uid}">${nameHtml(c.username, c.role)}</a>${anLvlTag(c)}<time>${anAgo(c.created_at)}</time>${mine(c) ? `<button type="button" class="an-kx" data-id="${c.id}">Hapus</button>` : ''}</div><p>${esc(c.isi)}</p></div></div>`).join('') : '<p class="note">Belum ada komentar. Jadilah yang pertama.</p>';
    loadPps(r.map(c => ({ uid: c.uid, pv: c.pv })));
  };
  inp.onfocus = () => { if (!anLogged()) { inp.blur(); anLogin(); } };
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = '';
    if (!anLogged()) return anLogin();
    const t = inp.value.trim(); if (!t) return;
    const r = await anCall('manga_komen_kirim', { p_id: mid, p_isi: t, p_ch: chId || null }, true);
    if (r.error) { err.textContent = mnErr(r); return; }
    inp.value = ''; load();
  };
  list.onclick = async e => {
    const b = e.target.closest('.an-kx'); if (!b || !(await konfirm('Hapus komentar ini?'))) return;
    const r = await anCall('manga_komen_hapus', { p_komen: +b.dataset.id }, true);
    if (r.error) err.textContent = mnErr(r); else load();
  };
  load();
}

/* ---------- Detail manga ---------- */
async function mnDetail(id) {
  app.innerHTML = '<div class="ani"><p class="note">Memuat…</p></div>';
  const r = await anCall('manga_detail', { p_id: id }, true);
  if (location.hash !== '#manga/m/' + id) return;
  if (r.error) { app.innerHTML = `<div class="ani">${mnBack}<section class="notice"><p>${esc(mnErr(r))}</p></section></div>`; return; }
  const a = r.manga, chs = anArr(r.chapter);
  document.title = a.judul + ' – MangaLynn';
  const lt = anArr(await mnLanjut()), mineLt = lt.find(x => x.manga_id === a.id);
  const ltIds = new Set(lt.filter(x => x.manga_id === a.id).map(x => x.id));
  const first = chs[0];
  let fav = !!r.fav, desc = mnLs('manga_urut', 'desc') !== 'asc';
  app.innerHTML = `<div class="ani">${mnBack}
    <section class="an-det"><div class="an-det-p">${anPosterHtml(a.poster, a.judul, '', a.status)}</div>
      <div class="an-det-i"><h1>${esc(a.judul)}</h1>
        <div class="an-chips sm">${a.tahun ? `<span class="an-chip">${a.tahun}</span>` : ''}<span class="an-chip">${a.status === 'tamat' ? 'Tamat' : 'On-going'}</span><span class="an-chip">${chs.length} chapter</span><span class="an-chip">${(+a.views).toLocaleString('id-ID')} dibaca</span></div>
        ${a.status === 'ongoing' && a.hari ? `<div class="an-chips sm"><span class="an-chip jd">Rilis tiap ${AN_HARI[a.hari]}</span></div>` : ''}
        <div class="an-chips sm">${(a.genre || []).map(g => `<span class="an-chip g">${esc(g)}</span>`).join('')}</div>
        <div class="row an-act">${mineLt ? `<a class="btn" href="#manga/c/${mineLt.id}">Lanjut ${mnChL(mineLt.nomor)}</a>` : first ? `<a class="btn" href="#manga/c/${first.id}">Mulai baca</a>` : ''}<button type="button" class="btn ghost" id="mnFav">${fav ? '★ Favorit' : '☆ Favorit'}</button>${isOwner() ? `<a class="mini" href="#manga/owner/${a.id}">Kelola</a>` : ''}</div>
      </div></section>
    ${a.sinopsis ? `<p class="an-sin" id="mnSin">${esc(a.sinopsis)}</p><button type="button" class="mini" id="mnSinB">Selengkapnya</button>` : ''}
    <div class="an-sec-h"><h2 class="an-h2">Chapter</h2><button type="button" class="mini" id="mnUrut"></button></div>
    <div id="mnChs"></div>
    <h2 class="an-h2">Komentar</h2><div id="mnKm" class="an-km"></div></div>`;
  const sin = $('#mnSin'); if (sin) { sin.classList.add('clamp'); $('#mnSinB').onclick = () => { const c = sin.classList.toggle('clamp'); $('#mnSinB').textContent = c ? 'Selengkapnya' : 'Ringkas'; }; }
  const paint = () => {
    $('#mnUrut').textContent = desc ? 'Terbaru dulu ↓' : 'Terlama dulu ↑';
    const l = desc ? chs.slice().reverse() : chs;
    $('#mnChs').innerHTML = l.length ? `<div class="an-eps">${l.map(e => `<a class="an-epb${ltIds.has(e.id) ? ' on' : ''}" href="#manga/c/${e.id}" title="${esc(e.judul || '')}">${anNo(e.nomor)}<small>${e.ada ? '' : '—'}</small></a>`).join('')}</div>` : '<p class="note">Belum ada chapter.</p>';
  };
  $('#mnUrut').onclick = () => { desc = !desc; mnLsSet('manga_urut', desc ? 'desc' : 'asc'); paint(); };
  paint();
  $('#mnFav').onclick = async () => {
    if (!anLogged()) return anLogin();
    const x = await anCall('manga_fav_manga', { p_id: a.id }, true);
    if (x.error) return anToast(mnErr(x));
    fav = x.fav; $('#mnFav').textContent = fav ? '★ Favorit' : '☆ Favorit'; anToast(fav ? 'Masuk favorit' : 'Dihapus dari favorit');
  };
  mnKomen($('#mnKm'), a.id, null);
}

/* ---------- Pembaca ---------- */
let mnRd = null;   // pembaca aktif: { save, timer, tick, keys, hide, vis }
function mnStop() {
  if (!mnRd) return;
  const p = mnRd; mnRd = null;
  try { p.save(true); } catch (e) { /* abaikan */ }
  clearInterval(p.timer); clearInterval(p.tick);
  document.removeEventListener('keydown', p.keys); document.removeEventListener('visibilitychange', p.vis); window.removeEventListener('pagehide', p.hide);
  document.body.classList.remove('mn-reader');
}

/* teks halaman -> daftar { src, fb }. Boleh: satu link folder Drive, atau link gambar satu per baris (Drive file / link langsung). */
async function mnPages(txt) {
  const links = String(txt || '').match(/https?:\/\/[^\s,]+/g) || [];
  if (!links.length) throw new Error('Chapter ini belum punya halaman.');
  const img = id => ({ src: `https://lh3.googleusercontent.com/d/${id}=w1600`, fb: `https://drive.google.com/thumbnail?id=${id}&sz=w1600` });
  const fold = links.map(u => (u.match(/\/folders\/([\w-]+)/) || [])[1]).find(Boolean);
  if (fold) {
    if (typeof AN_KEY === 'undefined' || !AN_KEY) throw new Error('Link folder Drive butuh kunci API Drive (DRIVE_API_KEY di config.js). Atau tempel link gambar satu per satu.');
    const ck = 'mn_dir_' + fold;
    let files = null; try { files = JSON.parse(sessionStorage.getItem(ck) || 'null'); } catch (e) { files = null; }
    if (!files) {
      files = []; let tok = '';
      do {
        const q = `'${fold}' in parents and trashed=false and mimeType contains 'image/'`;
        const u = 'https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q) + '&orderBy=name&pageSize=1000&fields=nextPageToken,files(id,name)&key=' + encodeURIComponent(AN_KEY) + (tok ? '&pageToken=' + encodeURIComponent(tok) : '');
        const res = await fetch(u); const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j && j.error && j.error.message ? 'Drive: ' + j.error.message : 'Folder Drive tidak bisa dibuka (HTTP ' + res.status + ').');
        files = files.concat(j.files || []); tok = j.nextPageToken || '';
      } while (tok);
      files.sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true, sensitivity: 'base' }));
      try { sessionStorage.setItem(ck, JSON.stringify(files)); } catch (e) { /* abaikan */ }
    }
    if (!files.length) throw new Error('Folder Drive kosong atau belum dibagikan (Siapa saja yang memiliki link).');
    return files.map(f => img(f.id));
  }
  return links.map(u => { const id = /(drive|docs)\.google\.com/.test(u) ? anDriveId(u) : ''; return id ? img(id) : { src: u, fb: '' }; });
}

async function mnReader(chId) {
  app.innerHTML = '<div class="ani"><p class="note">Memuat…</p></div>';
  const r = await anCall('manga_ch_buka', { p_ch: chId }, true);
  if (location.hash !== '#manga/c/' + chId) return;
  const errPage = t => { document.body.classList.remove('mn-reader'); app.innerHTML = `<div class="ani">${mnBack}<section class="notice"><p>${esc(t)}</p></section></div>`; };
  if (r.error) return errPage(mnErr(r));
  const C = r.ch, M = r.manga;
  document.title = `${M.judul} ${mnChL(C.nomor)} – MangaLynn`;
  let pages;
  try { pages = await mnPages(C.halaman); } catch (e) { return errPage(e.message || 'Gagal memuat halaman.'); }
  if (location.hash !== '#manga/c/' + chId) return;
  const total = pages.length;
  const lt = mnLtGet().find(x => x.id === C.id);
  let cur = Math.min(Math.max(1, +r.hal || (lt && lt.hal) || 1), total);          // halaman sekarang (mulai 1)
  let mode = mnLs('manga_mode', 'scroll') === 'slide' ? 'slide' : 'scroll';
  let dir = mnLs('manga_dir', 'rtl') === 'ltr' ? 'ltr' : 'rtl';
  let fit = mnLs('manga_fit', 'pas') === 'penuh' ? 'penuh' : 'pas';
  let liked = !!r.liked, fav = !!r.fav, likes = +r.likes || 0;
  const navBtn = (id, label, text) => id ? `<a class="mn-b" href="#manga/c/${id}" aria-label="${label}">${text}</a>` : `<span class="mn-b off" aria-hidden="true">${text}</span>`;

  app.innerHTML = `<div class="ani mn-ani"><div class="mn-rd" id="mnRd">
    <header class="mn-bar mn-top"><a class="mn-b" href="#manga/m/${M.id}" aria-label="Kembali ke daftar chapter">‹</a><div class="mn-ti"><b>${esc(M.judul)}</b><small>${mnChL(C.nomor)}${C.judul ? ' · ' + esc(C.judul) : ''}</small></div><button type="button" class="mn-b" id="mnSetB" aria-label="Pengaturan baca">Atur</button></header>
    <div class="mn-view" id="mnV"></div>
    <footer class="mn-bar mn-bot"><div class="mn-pgi"><span id="mnPn">${cur} / ${total}</span><input type="range" id="mnRg" min="1" max="${total}" value="${cur}" aria-label="Halaman"></div>
      <div class="mn-acts">${navBtn(r.prev, 'Chapter sebelumnya', '« Prev')}<button type="button" class="mn-b" id="mnLk" aria-label="Suka"></button><button type="button" class="mn-b" id="mnFv" aria-label="Favorit"></button><button type="button" class="mn-b" id="mnCm" aria-label="Komentar">${anIc('chat')}</button>${navBtn(r.next, 'Chapter berikutnya', 'Next »')}</div></footer>
    <div class="mn-pop" id="mnSet" hidden><div class="mn-pop-b"><h3>Pengaturan baca</h3>
      <p class="mn-pl">Mode</p><div class="an-chips sm" data-k="mode"><button type="button" class="an-chip" data-v="scroll">Scroll</button><button type="button" class="an-chip" data-v="slide">Slide</button></div>
      <p class="mn-pl">Arah slide</p><div class="an-chips sm" data-k="dir"><button type="button" class="an-chip" data-v="rtl">Kanan → kiri (manga)</button><button type="button" class="an-chip" data-v="ltr">Kiri → kanan</button></div>
      <p class="mn-pl">Ukuran halaman</p><div class="an-chips sm" data-k="fit"><button type="button" class="an-chip" data-v="pas">Pas layar</button><button type="button" class="an-chip" data-v="penuh">Lebar penuh</button></div>
      <p class="hint">Slide: ketuk sisi layar atau geser untuk ganti halaman, ketuk tengah untuk menampilkan menu. Scroll: gulir ke bawah.</p>
      <div class="row"><button type="button" class="btn" id="mnSetX">Selesai</button></div></div></div>
    <div class="mn-pop" id="mnSh" hidden><div class="mn-pop-b mn-sheet"><div class="mn-sh-h"><b>Komentar ${mnChL(C.nomor)}</b><button type="button" class="mini" id="mnShX">Tutup</button></div><div id="mnKm" class="an-km"></div></div></div>
  </div></div>`;
  document.body.classList.add('mn-reader');
  const rd = $('#mnRd'), v = $('#mnV');

  /* ---- progres & XP ---- */
  let acc = 0, lastAct = Date.now(), dirty = false, userMoved = false, saveT = 0;
  const act = () => { lastAct = Date.now(); };
  const save = final => {
    clearTimeout(saveT); dirty = false;
    const sec = Math.min(60, Math.floor(acc)); acc -= sec;
    mnLtPut({ id: C.id, nomor: C.nomor, manga_id: M.id, manga_judul: M.judul, poster: M.poster, hal: cur, total });
    if (anLogged()) anCall('manga_lanjut_simpan', { p_ch: C.id, p_hal: cur, p_total: total, p_detik: sec }, true);
  };
  const setPage = n => {
    n = Math.min(Math.max(1, n), total); if (n === cur && $('#mnPn').dataset.s) return;
    cur = n; $('#mnPn').dataset.s = '1'; $('#mnPn').textContent = cur + ' / ' + total; $('#mnRg').value = cur;
    dirty = true; clearTimeout(saveT); saveT = setTimeout(() => save(false), 4000);
  };

  /* ---- gambar: coba cadangan lalu tampilkan tombol coba lagi ---- */
  v.addEventListener('load', e => { const t = e.target; if (t.tagName !== 'IMG') return; t.parentElement.classList.add('ok'); t.parentElement.classList.remove('bad'); const b = t.parentElement.querySelector('.mn-retry'); if (b) b.remove(); }, true);
  v.addEventListener('error', e => {
    const t = e.target; if (t.tagName !== 'IMG') return;
    const p = pages[+t.dataset.i] || {}, wrap = t.parentElement;
    if (p.fb && !t.dataset.fb) { t.dataset.fb = '1'; t.src = p.fb; return; }
    wrap.classList.add('bad');
    if (!wrap.querySelector('.mn-retry')) wrap.insertAdjacentHTML('beforeend', '<button type="button" class="mn-retry">Gagal memuat · ketuk untuk coba lagi</button>');
  }, true);
  v.addEventListener('click', e => {
    const b = e.target.closest('.mn-retry'); if (!b) return; e.stopPropagation();
    const img = b.parentElement.querySelector('img'), p = pages[+img.dataset.i]; b.remove(); img.dataset.fb = ''; img.src = ''; img.src = p.src;
  });

  const endHtml = `<div class="mn-end"><p><b>Akhir ${mnChL(C.nomor)}</b></p><div class="row">${r.prev ? `<a class="btn ghost" href="#manga/c/${r.prev}">‹ Sebelumnya</a>` : ''}<a class="btn ghost" href="#manga/m/${M.id}">Daftar chapter</a>${r.next ? `<a class="btn" href="#manga/c/${r.next}">Berikutnya ›</a>` : ''}</div>${r.next ? '' : '<p class="hint">Ini chapter terakhir yang tersedia.</p>'}</div>`;
  const toggleBars = () => rd.classList.toggle('hide');
  const forward = () => { if (cur < total) return slideTo(cur + 1); if (r.next) location.hash = '#manga/c/' + r.next; else anToast('Ini chapter terakhir'); };
  const backward = () => { if (cur > 1) return slideTo(cur - 1); if (r.prev) location.hash = '#manga/c/' + r.prev; else anToast('Ini halaman pertama'); };
  let slideTo = () => {}, goPage = () => {};

  /* ---- render menurut mode ---- */
  function render() {
    v.onscroll = null; v.onclick = null; v.ontouchstart = null; v.ontouchend = null; v.scrollTop = 0;
    v.className = `mn-view mn-${mode} fit-${fit}`;
    document.querySelectorAll('#mnSet [data-k]').forEach(g => g.querySelectorAll('.an-chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === ({ mode, dir, fit })[g.dataset.k]))));
    $('#mnSet [data-k="dir"]').style.opacity = mode === 'slide' ? '1' : '.45';
    if (mode === 'scroll') {
      v.innerHTML = pages.map((p, i) => `<div class="mn-pg" data-i="${i}"><img alt="Halaman ${i + 1}" data-i="${i}" decoding="async" ${i < 4 ? '' : 'loading="lazy"'} src="${esc(p.src)}"></div>`).join('') + endHtml;
      const kids = Array.from(v.querySelectorAll('.mn-pg'));
      let ticking = false, lastTop = 0;
      v.onscroll = () => {
        userMoved = true;
        if (ticking) return; ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          const y = v.scrollTop + v.clientHeight * 0.35;
          let lo = 0, hi = kids.length - 1;
          while (lo < hi) { const m = (lo + hi + 1) >> 1; if (kids[m].offsetTop <= y) lo = m; else hi = m - 1; }
          setPage(lo + 1);
          const d = v.scrollTop - lastTop; lastTop = v.scrollTop;
          if (v.scrollTop < 40 || v.scrollTop + v.clientHeight > v.scrollHeight - 40 || d < -6) rd.classList.remove('hide'); else if (d > 8) rd.classList.add('hide');
        });
      };
      v.onclick = e => { if (e.target.closest('.mn-retry,a,button')) return; toggleBars(); };
      goPage = n => { const k = kids[Math.min(Math.max(1, n), total) - 1]; if (k) v.scrollTop = k.offsetTop; };
      if (cur > 1) { userMoved = false; [0, 500, 1400, 2800].forEach(ms => setTimeout(() => { if (!userMoved && mnRd) goPage(cur); }, ms)); }
    } else {
      v.innerHTML = '<div class="mn-sl" id="mnSl"><img id="mnSi" alt="" decoding="async" data-i="0"></div>';
      const sl = $('#mnSl'), im = $('#mnSi');
      const pre = i => { if (i >= 0 && i < total) { const x = new Image(); x.src = pages[i].src; } };
      const show = n => {
        n = Math.min(Math.max(1, n), total);
        sl.classList.remove('ok', 'bad'); const b = sl.querySelector('.mn-retry'); if (b) b.remove();
        im.dataset.fb = ''; im.dataset.i = String(n - 1); im.src = pages[n - 1].src; sl.scrollTop = 0;
        setPage(n); pre(n); pre(n + 1);
      };
      slideTo = show; goPage = show;
      const fwd = () => (dir === 'rtl' ? forward : forward)();   // arah halaman "maju" selalu forward(); arah dipakai untuk zona ketuk & geser
      const leftAct = dir === 'rtl' ? fwd : backward, rightAct = dir === 'rtl' ? backward : fwd;
      let sx = 0, sy = 0, swiped = 0;
      sl.ontouchstart = e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; };
      sl.ontouchend = e => {
        const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = Date.now(); (dx > 0 ? (dir === 'rtl' ? fwd : backward) : (dir === 'rtl' ? backward : fwd))(); }
      };
      sl.onclick = e => {
        if (e.target.closest('.mn-retry')) return;
        if (Date.now() - swiped < 350) return;
        const x = e.clientX / innerWidth;
        if (x < 0.3) leftAct(); else if (x > 0.7) rightAct(); else toggleBars();
      };
      show(cur);
    }
  }

  /* ---- suka, favorit, komentar ---- */
  const paintAct = () => {
    $('#mnLk').innerHTML = anIc('heart', liked) + `<small>${likes}</small>`; $('#mnLk').classList.toggle('on', liked);
    $('#mnFv').innerHTML = anIc('star', fav); $('#mnFv').classList.toggle('on', fav);
  };
  paintAct();
  $('#mnLk').onclick = async () => {
    if (!anLogged()) return anLogin();
    const x = await anCall('manga_like', { p_ch: C.id }, true); if (x.error) return anToast(mnErr(x));
    liked = x.liked; likes = +x.likes; paintAct();
  };
  $('#mnFv').onclick = async () => {
    if (!anLogged()) return anLogin();
    const x = await anCall('manga_fav_chapter', { p_ch: C.id }, true); if (x.error) return anToast(mnErr(x));
    fav = x.fav; paintAct(); anToast(fav ? 'Chapter masuk favorit' : 'Dihapus dari favorit');
  };
  let kmLoaded = false;
  $('#mnCm').onclick = () => { $('#mnSh').hidden = false; if (!kmLoaded) { kmLoaded = true; mnKomen($('#mnKm'), M.id, C.id); } };
  $('#mnShX').onclick = () => { $('#mnSh').hidden = true; };
  $('#mnSh').onclick = e => { if (e.target.id === 'mnSh') $('#mnSh').hidden = true; };
  $('#mnSetB').onclick = () => { $('#mnSet').hidden = false; };
  $('#mnSetX').onclick = () => { $('#mnSet').hidden = true; };
  $('#mnSet').onclick = e => {
    if (e.target.id === 'mnSet') { $('#mnSet').hidden = true; return; }
    const b = e.target.closest('.an-chip'); if (!b) return;
    const k = b.closest('[data-k]').dataset.k, val = b.dataset.v;
    if (k === 'mode') { mode = val; mnLsSet('manga_mode', val); } else if (k === 'dir') { dir = val; mnLsSet('manga_dir', val); } else { fit = val; mnLsSet('manga_fit', val); }
    render();
  };
  $('#mnRg').oninput = () => { userMoved = true; goPage(+$('#mnRg').value); };

  /* ---- papan ketik, aktivitas, simpan berkala ---- */
  const keys = e => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    act();
    if (mode === 'slide') {
      if (e.key === 'ArrowRight') { e.preventDefault(); (dir === 'rtl' ? backward : forward)(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); (dir === 'rtl' ? forward : backward)(); }
      else if (e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); forward(); }
      else if (e.key === 'PageUp') { e.preventDefault(); backward(); }
    }
  };
  document.addEventListener('keydown', keys);
  ['touchstart', 'pointerdown', 'wheel'].forEach(ev => rd.addEventListener(ev, act, { passive: true }));
  v.addEventListener('scroll', act, { passive: true });
  const tick = setInterval(() => { if (!document.hidden && Date.now() - lastAct < 90000) acc += 1; }, 1000);
  const timer = setInterval(() => { if (dirty || acc >= 10) save(false); }, 15000);
  const hide = () => save(true), vis = () => { if (document.hidden) save(false); };
  window.addEventListener('pagehide', hide); document.addEventListener('visibilitychange', vis);
  mnRd = { save, timer, tick, keys, hide, vis };

  render();
  setPage(cur); save(false);
  setTimeout(() => { if (mnRd && !userMoved) rd.classList.add('hide'); }, 3200);
}

/* ---------- Profil (level MangaLynn) ---------- */
const mnUserRow = (u, me) => `<div class="an-ur"><a class="an-ur-l" href="#manga/u/${u.uid}">${avaHtml(u.uid, anUName(u))}<span>${nameHtml(anUName(u), u.role)}<small>${anLvlHtml(u)}</small></span></a>${me != null && me !== u.uid ? `<button type="button" class="mini" data-f="${u.uid}">${u.saya_ikuti ? 'Mengikuti' : 'Ikuti'}</button>` : ''}</div>`;
async function mnProfil(uid) {
  const own = uid == null, hash = own ? '#manga/u' : '#manga/u/' + uid;
  if (own && !anLogged()) { app.innerHTML = `<div class="ani">${mnBack}<section class="notice"><h2>Profil</h2><p>Masuk akun chat dulu untuk melihat profilmu.</p><button type="button" class="btn" id="mnPL">Masuk</button></section></div>`; $('#mnPL').onclick = anLogin; return; }
  app.innerHTML = '<div class="ani"><p class="note">Memuat…</p></div>';
  const r = await anCall('manga_profil', own ? {} : { p_uid: uid }, true);
  if (location.hash !== hash) return;
  if (r.error) { app.innerHTML = `<div class="ani">${mnBack}<section class="notice"><p>${esc(mnErr(r))}</p></section></div>`; return; }
  const u = r.u, saya = !!r.saya, me = anLogged() ? (isOwner() ? 0 : (chat && chat.uid) || null) : null, bn = anBannerSrc(r.banner);
  const pct = u.uid === 0 || !r.per ? 100 : Math.max(0, Math.min(100, Math.round((1 - (r.sisa || 0) / r.per) * 100)));
  document.title = anUName(u) + ' – MangaLynn';
  const tabs = saya ? [['history', 'History'], ['pengikut', 'Pengikut'], ['mengikuti', 'Mengikuti'], ['teman', 'Teman'], ['cari', 'Cari']] : [['pengikut', 'Pengikut'], ['mengikuti', 'Mengikuti'], ['teman', 'Teman']];
  if (!tabs.some(t => t[0] === mnPTab)) mnPTab = tabs[0][0];
  app.innerHTML = `<div class="ani">${mnBack}
    <section class="an-pf${bn ? ' has-bg' : ''}">${bn ? `<img class="an-pf-bg" src="${esc(bn.src)}" alt="">` : ''}<div class="an-pf-t">${avaHtml(u.uid, anUName(u))}<div><h1>${nameHtml(anUName(u), u.role)}</h1><span class="idk" data-uid="${u.uid}"></span><div>${anLvlHtml(u)}</div><small class="note">Level MangaLynn</small>${r.diikuti_saya && !saya ? '<small class="note"> · Mengikutimu</small>' : ''}</div></div>
      ${r.bio ? `<p class="an-bio">${esc(r.bio)}</p>` : ''}<div class="an-bar2"><span style="width:${pct}%"></span></div>
      <small class="note">${u.uid === 0 ? 'Level Owner' : `Total baca ${anMenit(r.detik)}${r.sisa ? ` · ${anMenit(r.sisa)} lagi ke lvl ${u.lvl + 1}` : ' · level maksimal'}`}</small>
      <div class="an-pf-s"><b>${r.pengikut}</b> pengikut · <b>${r.mengikuti}</b> mengikuti · <b>${r.teman}</b> teman</div>
      ${!saya && me != null ? `<button type="button" class="btn${u.saya_ikuti ? ' ghost' : ''}" id="mnFol">${u.saya_ikuti ? 'Berhenti mengikuti' : 'Ikuti'}</button>` : ''}${!saya && me == null ? '<button type="button" class="btn" id="mnPL">Masuk untuk mengikuti</button>' : ''}
      ${saya ? `<details class="an-ed"><summary>Edit foto &amp; bio</summary><div class="an-form"><div class="row"><button type="button" class="mini" id="mnFoto">Ganti foto profil</button><a class="mini" href="#anime/u">Banner &amp; Lover di AnimeLynn</a></div><label class="fld">Bio<textarea id="mnBio" rows="3" maxlength="200">${esc(r.bio || '')}</textarea></label><p class="err" id="mnBioE" role="alert"></p><div class="row"><button type="button" class="btn" id="mnBioS">Simpan bio</button></div><p class="hint">Foto, bio, banner, pengikut, dan teman dipakai bersama AnimeLynn. Hanya level yang terpisah.</p></div></details>` : ''}</section>
    <div class="tabs" id="mnPT" role="tablist">${tabs.map(([k, n]) => `<button type="button" class="tab" role="tab" data-t="${k}" aria-selected="${mnPTab === k}">${n}</button>`).join('')}</div><div id="mnPB"></div></div>`;
  if ($('#mnPL')) $('#mnPL').onclick = anLogin;
  if ($('#mnFol')) $('#mnFol').onclick = async () => { const x = await anCall('anime_ikut_toggle', { p_uid: u.uid }, true); if (x.error) return anToast(mnErr(x)); mnProfil(uid); };
  if ($('#mnFoto')) $('#mnFoto').onclick = () => { try { openPp(); } catch (e) { anToast('Foto profil: buka lewat tombol Chat di Home.'); } };
  if ($('#mnBioS')) $('#mnBioS').onclick = async () => {
    const x = await anCall('anime_bio_simpan', { p_bio: anVal('mnBio') }, true);
    if (x.error) { $('#mnBioE').textContent = mnErr(x); return; } anToast('Bio tersimpan');
  };
  $('#mnPT').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; mnPTab = b.dataset.t; $('#mnPT').querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', t === b)); mnPBody(u.uid, saya, me, uid); };
  mnPBody(u.uid, saya, me, uid);
}
async function mnPBody(tuid, saya, me, uidArg) {
  const box = $('#mnPB'); if (!box) return;
  const wire = () => box.querySelectorAll('[data-f]').forEach(b => b.onclick = async () => {
    const x = await anCall('anime_ikut_toggle', { p_uid: +b.dataset.f }, true); if (x.error) return anToast(mnErr(x));
    b.textContent = x.ikut ? 'Mengikuti' : 'Ikuti';
  });
  const users = (list, kosong) => { list = anArr(list).filter(Boolean); box.insertAdjacentHTML('beforeend', list.length ? `<div class="an-ul">${list.map(u => mnUserRow(u, me)).join('')}</div>` : `<p class="note">${kosong}</p>`); loadPps(list.map(u => ({ uid: u.uid, pv: u.pv }))); wire(); };
  box.innerHTML = '<p class="note">Memuat…</p>';
  if (mnPTab === 'history' && saya) {
    const r = await anCall('manga_riwayat_list', {}, true); if (!$('#mnPB') || mnPTab !== 'history') return;
    const l = anArr(r.list);
    box.innerHTML = r.error ? `<p class="note">${esc(mnErr(r))}</p>` : (l.length ? `<div class="an-eplist">${l.map(e => mnRow(`#manga/c/${e.id}`, e.poster, e.manga_judul, `${mnChL(e.nomor)} · ${anAgo(e.last_at)}${e.total_detik > 0 ? ' · ' + anMenit(e.total_detik) : ''}`)).join('')}</div><p class="row"><button type="button" class="mini danger" id="mnRH">Hapus semua riwayat</button></p>` : '<p class="note">Belum ada riwayat baca.</p>');
    if ($('#mnRH')) $('#mnRH').onclick = async () => { if (!(await konfirm('Hapus semua riwayat baca? (Level tidak berkurang)'))) return; const x = await anCall('manga_riwayat_hapus', {}, true); if (x.error) return anToast(mnErr(x)); mnPBody(tuid, saya, me, uidArg); };
  } else if (mnPTab === 'cari') {
    box.innerHTML = `<form class="an-search" id="mnPF"><input id="mnPI" type="search" placeholder="Cari username atau ID (#5)…" maxlength="20" autocomplete="off" value="${esc(mnPQ)}"><button class="btn">Cari</button></form><div id="mnPR"></div>`;
    const go = async () => {
      const q = $('#mnPI').value.trim(); mnPQ = q; const out = $('#mnPR'); out.innerHTML = '<p class="note">Mencari…</p>';
      const r = await anCall('manga_cari_user', { p_q: await idUser(q) }, true); if (!$('#mnPR')) return;
      const l = anArr(r.list).filter(Boolean);
      out.innerHTML = l.length ? `<div class="an-ul">${l.map(u => mnUserRow(u, me)).join('')}</div>` : idKosong(q);
      loadPps(l.map(u => ({ uid: u.uid, pv: u.pv }))); out.querySelectorAll('[data-f]').forEach(b => b.onclick = async () => { const x = await anCall('anime_ikut_toggle', { p_uid: +b.dataset.f }, true); if (x.error) return anToast(mnErr(x)); b.textContent = x.ikut ? 'Mengikuti' : 'Ikuti'; });
    };
    $('#mnPF').onsubmit = e => { e.preventDefault(); go(); }; if (mnPQ) go();
  } else {
    const r = await anCall('manga_ikut_list', { p_uid: tuid, p_jenis: mnPTab }, true); if (!$('#mnPB')) return; box.innerHTML = '';
    if (r.error) box.innerHTML = `<p class="note">${esc(mnErr(r))}</p>`;
    else users(r.list, mnPTab === 'teman' ? 'Belum ada teman. Teman = saling mengikuti.' : 'Belum ada.');
  }
}

/* ---------- Chat Global MangaLynn (Channel 1 & 2) ---------- */
function mnChatView() {
  const box = $('#mnBody'); if (!box) return;
  mnCh.last = 0; mnCh.reply = null;
  document.body.classList.add('an-chatfs');
  box.innerHTML = `<div class="an-cfs"><div class="an-cfs-h"><button type="button" class="mini" data-go="home">‹ Kembali</button><b>Chat Global MangaLynn</b><div class="an-chips sm" id="mnChC">${[1, 2].map(c => `<button type="button" class="an-chip" data-ch="${c}" aria-pressed="${mnCh.ch === c}">Ch ${c}</button>`).join('')}</div></div>
    <div class="an-chat"><div class="chat-list an-cl" id="mnCl" aria-live="polite"><p class="chat-empty">Memuat…</p></div>
      <div class="chat-form"><div class="reply-bar" id="mnRb" hidden><span id="mnRt"></span><button type="button" id="mnRx" aria-label="Batal balas">×</button></div>
        <p class="err" id="mnCe" role="alert"></p>
        <form class="an-cf" id="mnCf" autocomplete="off"><input id="mnCm" maxlength="500" aria-label="Pesan" placeholder="${anLogged() ? 'Tulis pesan ke Channel ' + mnCh.ch + '…' : 'Masuk dulu untuk ikut ngobrol'}"${anLogged() ? '' : ' readonly'}><button class="btn">Kirim</button></form></div></div>
    </div>`;
  const inp = $('#mnCm');
  const setReply = x => { mnCh.reply = x; $('#mnRb').hidden = !x; $('#mnRt').textContent = x ? `Membalas ${x.nama}: ${x.teks}` : ''; };
  inp.onfocus = () => { if (!anLogged()) { inp.blur(); anLogin(); } };
  $('#mnRx').onclick = () => setReply(null);
  $('#mnChC').onclick = e => {
    const b = e.target.closest('[data-ch]'); if (!b || +b.dataset.ch === mnCh.ch) return;
    mnCh.ch = +b.dataset.ch; mnLsSet('manga_ch', String(mnCh.ch));
    document.querySelectorAll('#mnChC .an-chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.ch === mnCh.ch)));
    mnCh.last = 0; setReply(null); $('#mnCl').innerHTML = '<p class="chat-empty">Memuat…</p>';
    if (anLogged()) inp.placeholder = 'Tulis pesan ke Channel ' + mnCh.ch + '…';
    mnChatKick(true);
  };
  $('#mnCf').onsubmit = async e => {
    e.preventDefault(); $('#mnCe').textContent = '';
    if (!anLogged()) return anLogin();
    const t = inp.value.trim(); if (!t) return;
    const r = await anCall('manga_chat_kirim', { p_channel: mnCh.ch, p_isi: t, p_balas: mnCh.reply ? mnCh.reply.id : null }, true);
    if (r.error) { $('#mnCe').textContent = mnErr(r); return; }
    inp.value = ''; setReply(null); mnChatKick(false);
  };
  $('#mnCl').onclick = async e => {
    const row = e.target.closest('.msg-row'); if (!row) return;
    const q = e.target.closest('.quote');
    if (q) {
      const t = $(`#mnCl .msg-row[data-id="${+q.dataset.to}"]`);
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
      const r = await anCall('manga_chat_hapus', { p_id: +row.dataset.id }, true);
      if (r.error) anToast(mnErr(r)); else row.remove();
    }
  };
  mnChatKick(true);
}
function mnChatKick(first) { const lt = ++mnChLoop; clearTimeout(mnChTimer); mnChatPoll(lt, first); }
async function mnChatPoll(lt, first) {
  if (lt !== mnChLoop) return;
  const box = $('#mnCl'); if (!box || !box.isConnected) return;
  const ch = mnCh.ch;
  const r = await anCall('manga_chat_baca', { p_channel: ch, p_after: mnCh.last }, true);
  if (lt !== mnChLoop || !$('#mnCl') || ch !== mnCh.ch) return;
  if (r && Array.isArray(r.pesan)) {
    if (first && !r.pesan.length) box.innerHTML = `<p class="chat-empty">Belum ada pesan di Channel ${ch}. Mulai obrolannya!</p>`;
    mnChatAdd(r.pesan);
  } else if (first) box.innerHTML = `<p class="chat-empty">${esc(mnErr(r))}</p>`;
  mnChTimer = setTimeout(() => mnChatPoll(lt, false), document.hidden ? 8000 : 3000);
}
function mnChatAdd(list) {
  if (!list.length) return;
  const box = $('#mnCl'); if (!box) return;
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const empty = box.querySelector('.chat-empty'); if (empty) empty.remove();
  const pps = [], owner = isOwner();
  for (const m of list) {
    if (m.id <= mnCh.last) continue;
    mnCh.last = m.id; pps.push({ uid: m.uid, pv: m.pv });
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

/* ---------- Panel Owner ---------- */
async function mnOwner(id) {
  if (!isOwner()) { app.innerHTML = `<div class="ani">${mnBack}<section class="notice"><h2>Panel Owner</h2><p>Khusus Owner. Tekan tombol Owner di atas lalu login.</p></section></div>`; return; }
  return id ? mnOwnerCh(id) : mnOwnerList();
}
async function mnOwnerList() {
  app.innerHTML = '<div class="ani"><p class="note">Memuat…</p></div>';
  const l = await anCall('manga_list', { p_urut: 'abjad', p_limit: 200 });
  if (location.hash !== '#manga/owner') return;
  const form = a => `<form class="notice an-form" id="mnAf"><h2>${a.id ? 'Ubah manga' : 'Tambah manga'}</h2>
    <label class="fld">Judul<input id="mfJ" maxlength="150" required value="${esc(a.judul || '')}"></label>
    <label class="fld">Link poster (gambar atau Drive)<input id="mfP" inputmode="url" placeholder="https://…" value="${esc(a.poster || '')}"></label>
    <label class="fld">Genre (pisah koma)<input id="mfG" placeholder="aksi, komedi, fantasi" value="${esc((a.genre || []).join(', '))}"></label>
    <label class="fld">Status<select id="mfS"><option value="ongoing"${a.status !== 'tamat' ? ' selected' : ''}>On-going</option><option value="tamat"${a.status === 'tamat' ? ' selected' : ''}>Tamat</option></select></label>
    <div class="an-2b"><label class="fld">Tahun<input id="mfT" type="number" min="1950" max="2100" value="${a.tahun || ''}"></label><label class="fld">Hari rilis chapter<select id="mfH"><option value="">— belum ada —</option>${AN_HARI.slice(1).map((n, i) => `<option value="${i + 1}"${a.hari === i + 1 ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <label class="fld">Sinopsis<textarea id="mfD" rows="4" maxlength="3000">${esc(a.sinopsis || '')}</textarea></label>
    <p class="err" id="mfE" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="mfX">Batal</button><button class="btn">Simpan</button></div></form>`;
  app.innerHTML = `<div class="ani">${mnBack}<div class="an-head"><h1>Panel Owner MangaLynn</h1><button type="button" class="btn" id="mnAdd">+ Tambah manga</button></div>
    <p class="row"><a class="mini" href="#manga/owner/level">Kecepatan level MangaLynn</a><a class="mini" href="#anime/owner/role">Level &amp; Logo (role)</a></p>
    <div id="mnFormBox"></div>
    ${Array.isArray(l) ? (l.length ? `<div class="an-ol">${l.map(a => `<div class="an-or" data-id="${a.id}"><span><b>${esc(a.judul)}</b><small>${a.jml_ch} chapter · ${a.status === 'tamat' ? 'Tamat' : 'On-going'}${a.hari ? ' · rilis ' + AN_HARI[a.hari] : ''}</small></span><span class="row"><a class="mini" href="#manga/owner/${a.id}">Chapter</a><button type="button" class="mini" data-a="ubah">Ubah</button><button type="button" class="mini danger" data-a="hapus">Hapus</button></span></div>`).join('')}</div>` : '<p class="note">Belum ada manga.</p>') : `<section class="notice"><p>${esc(mnErr(l))}</p></section>`}</div>`;
  const box = $('#mnFormBox');
  const open = a => {
    box.innerHTML = form(a); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#mfX').onclick = () => { box.innerHTML = ''; };
    $('#mnAf').onsubmit = async e => {
      e.preventDefault();
      const r = await anCall('manga_owner_simpan', { p_data: { id: a.id || null, judul: anVal('mfJ'), poster: anVal('mfP'), genre: anVal('mfG'), status: anVal('mfS'), tahun: anVal('mfT'), hari: anVal('mfH'), sinopsis: anVal('mfD') } });
      if (r.error) { $('#mfE').textContent = mnErr(r); return; }
      anToast('Tersimpan'); mnOwnerList();
    };
  };
  $('#mnAdd').onclick = () => open({});
  const lst = document.querySelector('.an-ol');
  if (lst) lst.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const mid = +b.closest('.an-or').dataset.id;
    if (b.dataset.a === 'hapus') {
      if (!(await konfirm('Hapus manga ini beserta semua chapter dan komentarnya?'))) return;
      const r = await anCall('manga_owner_hapus', { p_id: mid }); if (r.error) return anToast(mnErr(r)); anToast('Dihapus'); return mnOwnerList();
    }
    const d = await anCall('manga_detail', { p_id: mid }); if (d.error) return anToast(mnErr(d));
    open(Object.assign({ id: mid }, d.manga));
  };
}
/* cek isi halaman chapter: link gambar, atau SATU link folder Drive */
function mnCekHal(t) {
  const links = String(t || '').match(/https?:\/\/[^\s,]+/g) || [];
  if (!links.length) return 'Isi minimal satu link: folder Drive atau link gambar (satu per baris).';
  const fold = links.filter(u => /\/folders\//.test(u));
  if (fold.length && links.length > 1) return 'Folder Drive: pakai SATU link folder saja (tanpa link lain).';
  return '';
}
async function mnOwnerCh(mid) {
  app.innerHTML = '<div class="ani"><p class="note">Memuat…</p></div>';
  const [d, cl] = await Promise.all([anCall('manga_detail', { p_id: mid }), anCall('manga_owner_ch_list', { p_id: mid })]);
  if (location.hash !== '#manga/owner/' + mid) return;
  const back = '<a class="back" href="#manga/owner">Panel Owner</a>';
  if (d.error || cl.error) { app.innerHTML = `<div class="ani">${back}<section class="notice"><p>${esc(mnErr(d.error ? d : cl))}</p></section></div>`; return; }
  const chs = anArr(cl.list);
  app.innerHTML = `<div class="ani">${back}<h1>${esc(d.manga.judul)}</h1>
    <form class="notice an-form" id="mnEf"><h2 id="mcH">Tambah chapter</h2><input type="hidden" id="mcId">
      <div class="an-2b"><label class="fld">Nomor<input id="mcN" inputmode="decimal" placeholder="1" required></label><label class="fld">Judul chapter (boleh kosong)<input id="mcJ" maxlength="150"></label></div>
      <label class="fld">Halaman<textarea id="mcH2" rows="5" placeholder="https://drive.google.com/drive/folders/…&#10;atau link gambar, satu per baris:&#10;https://drive.google.com/file/d/…/view&#10;https://…/002.jpg"></textarea></label>
      <p class="hint"><b>Cara paling mudah:</b> taruh semua gambar satu chapter dalam satu folder Google Drive (nama file berurutan: 001.jpg, 002.jpg, …), bagikan “Siapa saja yang memiliki link”, lalu tempel SATU link folder. Halaman diurutkan otomatis menurut nama file (butuh DRIVE_API_KEY di config.js, sama seperti AnimeLynn). Cara lain: tempel link gambar satu per baris (link file Drive atau link gambar langsung https), urutan baris = urutan halaman.</p>
      <p class="err" id="mcE" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="mcX" hidden>Batal ubah</button><button class="btn">Simpan chapter</button></div></form>
    <form class="notice an-form" id="mnBf"><h2>Tambah banyak sekaligus</h2>
      <p class="hint">Satu baris satu chapter: <b>nomor | link folder Drive</b> (atau beberapa link gambar dipisah spasi). Nomor yang sudah ada akan ditimpa. Contoh: <code>12 | https://drive.google.com/drive/folders/xxxx</code></p>
      <textarea id="mbT" rows="5" placeholder="1 | https://drive.google.com/drive/folders/…"></textarea>
      <p class="err" id="mbE" role="alert"></p><div class="row"><button class="btn">Simpan semua</button></div></form>
    <h2 class="an-h2">Chapter (${chs.length})</h2>
    ${chs.length ? `<div class="an-ol" id="mnEl">${chs.slice().reverse().map(e => `<div class="an-or" data-id="${e.id}"><span><b>Chapter ${anNo(e.nomor)}</b><small>${esc(e.judul || '')} ${e.halaman ? (/\/folders\//.test(e.halaman) ? 'folder Drive' : (e.halaman.match(/https?:\/\//g) || []).length + ' halaman') : 'kosong'}</small></span><span class="row"><a class="mini" href="#manga/c/${e.id}">Baca</a><button type="button" class="mini" data-a="ubah">Ubah</button><button type="button" class="mini danger" data-a="hapus">Hapus</button></span></div>`).join('')}</div>` : '<p class="note">Belum ada chapter.</p>'}</div>`;
  const reset = () => { $('#mnEf').reset(); $('#mcId').value = ''; $('#mcH').textContent = 'Tambah chapter'; $('#mcX').hidden = true; };
  $('#mcX').onclick = reset;
  $('#mnEf').onsubmit = async e => {
    e.preventDefault();
    const n = parseFloat(anVal('mcN').replace(',', '.'));
    if (isNaN(n)) { $('#mcE').textContent = 'Nomor chapter harus angka.'; return; }
    const bad = mnCekHal(anVal('mcH2')); if (bad) { $('#mcE').textContent = bad; return; }
    const r = await anCall('manga_owner_ch_simpan', { p_data: { id: anVal('mcId') || null, manga_id: mid, nomor: n, judul: anVal('mcJ'), halaman: anVal('mcH2') } });
    if (r.error) { $('#mcE').textContent = mnErr(r); return; }
    anToast('Tersimpan'); mnOwnerCh(mid);
  };
  $('#mnBf').onsubmit = async e => {
    e.preventDefault();
    const rows = [];
    for (const ln of anVal('mbT').split(/\r?\n/)) {
      if (!ln.trim()) continue;
      const p = ln.split(/\s*\|\s*|\t/).map(x => x.trim()), n = parseFloat((p[0] || '').replace(',', '.'));
      if (isNaN(n)) continue;
      const hal = (p.slice(1).join(' ').match(/https?:\/\/[^\s,]+/g) || []).join('\n');
      if (mnCekHal(hal)) continue;
      rows.push({ manga_id: mid, nomor: n, judul: '', halaman: hal });
    }
    if (!rows.length) { $('#mbE').textContent = 'Tidak ada baris yang valid (format: nomor | link).'; return; }
    const r = await anCall('manga_owner_ch_simpan', { p_data: rows });
    if (r.error) { $('#mbE').textContent = mnErr(r); return; }
    anToast(r.n + ' chapter tersimpan'); mnOwnerCh(mid);
  };
  const lst = $('#mnEl');
  if (lst) lst.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const ch = chs.find(x => x.id === +b.closest('.an-or').dataset.id); if (!ch) return;
    if (b.dataset.a === 'hapus') {
      if (!(await konfirm('Hapus chapter ' + anNo(ch.nomor) + '?'))) return;
      const r = await anCall('manga_owner_ch_hapus', { p_id: ch.id }); if (r.error) return anToast(mnErr(r)); anToast('Dihapus'); return mnOwnerCh(mid);
    }
    $('#mcId').value = ch.id; $('#mcN').value = anNo(ch.nomor); $('#mcJ').value = ch.judul || ''; $('#mcH2').value = ch.halaman || '';
    $('#mcH').textContent = 'Ubah chapter ' + anNo(ch.nomor); $('#mcX').hidden = false; $('#mnEf').scrollIntoView({ behavior: 'smooth' });
  };
}
async function mnOwnerLevel() {
  if (!isOwner()) { app.innerHTML = `<div class="ani">${mnBack}<section class="notice"><p>Khusus Owner.</p></section></div>`; return; }
  const r = await anCall('manga_per_info'); if (location.hash !== '#manga/owner/level') return;
  app.innerHTML = `<div class="ani"><a class="back" href="#manga/owner">Panel Owner</a><h1>Level MangaLynn</h1>
    <form class="notice an-form" id="mnLvF"><p>Level MangaLynn dihitung terpisah dari AnimeLynn. Tiap membaca sekian detik naik 1 level (maks lvl 10000).</p>
      <label class="fld">Detik membaca per level<input id="lvS" type="number" min="10" max="86400" value="${r && r.per ? +r.per : 180}"></label>
      <p class="hint">Bawaan 180 detik (3 menit). Mengubah angka ini ikut mengubah level semua orang. Logo &amp; nama role memakai pengaturan di AnimeLynn &gt; Level &amp; Logo.</p>
      <p class="err" id="lvE" role="alert"></p><div class="row"><button class="btn">Simpan</button></div></form></div>`;
  $('#mnLvF').onsubmit = async e => {
    e.preventDefault();
    const x = await anCall('manga_owner_per_simpan', { p_detik: parseInt(anVal('lvS'), 10) || 0 });
    if (x.error) { $('#lvE').textContent = mnErr(x); return; } anToast('Tersimpan');
  };
}
