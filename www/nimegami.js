/* NIMEGAMI (v162): website streaming anime (data diambil dari nimegami.id lewat Edge Function scrape-fetch, tanpa SQL tambahan).
   Alamat: #nimegami (beranda), #nimegami/cari/<kata>[/<hal>], #nimegami/k/<anime|movie|top>[/<hal>], #nimegami/genre, #nimegami/g/<slug>[/<hal>],
           #nimegami/a/<slug> (detail + episode), #nimegami/p/<slug>/<no-episode>/<no-sumber> (pemutar), #nimegami/fav (favorit).
   Syarat: sudah masuk akun (batas scrape-fetch dihitung per akun). Favorit & "Lanjut tonton" disimpan di perangkat ini (per akun).
   Logika baca halaman dari skrip nimegami.js buatan Vamz Spectre (VamxAPI), dipindah ke tampilan website.
   Memakai: $, app, esc, chat, isOwner, dmLogged, needLogin, scrapeFetch (scrape.js). Gaya kartu memakai kelas an-* (AnimeLynn) + nm-* (style.css). */
'use strict';

const NM_BASE = 'https://nimegami.id';
const NM_HDR = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7', Referer: NM_BASE + '/' };
const NM_TTL = 5 * 60 * 1000;
const nmMem = new Map();
let nmTok = 0;

/* ---------- penyimpanan lokal (per akun) ---------- */
const nmWho = () => isOwner() ? 'owner' : (typeof chat !== 'undefined' && chat ? chat.username : 'tamu');
const nmLsGet = (k, d) => { try { return JSON.parse(localStorage.getItem('nm_' + k + '_' + nmWho()) || 'null') || d; } catch (e) { return d; } };
const nmLsPut = (k, v) => { try { localStorage.setItem('nm_' + k + '_' + nmWho(), JSON.stringify(v)); } catch (e) { /* abaikan */ } };
const nmPref = (k, d) => { try { const v = localStorage.getItem('nm_pref_' + k); return v === null ? d : v; } catch (e) { return d; } };
const nmPrefSet = (k, v) => { try { localStorage.setItem('nm_pref_' + k, v); } catch (e) { /* abaikan */ } };
const nmIsFav = slug => nmLsGet('fav', []).some(x => x.slug === slug);
function nmFavToggle(rec) {
  let a = nmLsGet('fav', []);
  if (a.some(x => x.slug === rec.slug)) a = a.filter(x => x.slug !== rec.slug); else a.unshift({ slug: rec.slug, title: rec.title, poster: rec.poster });
  nmLsPut('fav', a.slice(0, 200)); return a.some(x => x.slug === rec.slug);
}
const nmLtGet = () => nmLsGet('lt', []);
function nmLtPut(rec) {
  const a = nmLtGet().filter(x => x.slug !== rec.slug); a.unshift(rec); nmLsPut('lt', a.slice(0, 20));
}

/* ---------- ambil & baca halaman ---------- */
const nmAbs = p => !p ? null : /^https?:\/\//i.test(p) ? p : p.startsWith('//') ? 'https:' + p : NM_BASE + (p.startsWith('/') ? p : '/' + p);
function nmUnwrap(src) {
  if (!src) return null;
  try { if (src.includes('/_next/image')) { const inner = new URL(nmAbs(src)).searchParams.get('url'); if (inner) return nmAbs(inner); } } catch (e) { /* pakai asli */ }
  return nmAbs(src);
}
const nmSlugOf = href => href ? href.replace(/^https?:\/\/[^/]+/, '').split('#')[0].split('?')[0].replace(/^\/+|\/+$/g, '') : null;
function nmB64Text(b) { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); }
async function nmFetch(url, opt) {
  opt = opt || {};
  const key = (opt.method || 'GET') + ' ' + url, hit = nmMem.get(key);
  if (!opt.fresh && hit && Date.now() - hit.t < NM_TTL) return hit.v;
  let j, salah;
  for (let i = 0; i < 2; i++) {
    try { j = await scrapeFetch({ url, method: opt.method || 'GET', headers: NM_HDR }); salah = null; if (j.status && j.status < 500) break; salah = new Error('HTTP ' + j.status); } catch (e) { salah = e; if (/belum dipasang|menolak|login|masuk/i.test(e.message)) break; }
  }
  if (salah) throw salah;
  if (!(j.status >= 200 && j.status < 400)) throw new Error('nimegami.id membalas HTTP ' + j.status);
  const v = { url: j.url || url, status: j.status, text: j.body || (j.bodyB64 ? nmB64Text(j.bodyB64) : '') };
  nmMem.set(key, { t: Date.now(), v }); if (nmMem.size > 40) nmMem.delete(nmMem.keys().next().value);
  return v;
}
const nmDoc = html => new DOMParser().parseFromString(html, 'text/html');
const nmTx = (el, s) => { const e = s ? el.querySelector(s) : el; return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
const nmAt = (el, s, a) => { const e = s ? el.querySelector(s) : el; return e ? e.getAttribute(a) : null; };

function nmCard(el) {
  const href = nmAt(el, 'a.card-title', 'href') || nmAt(el, 'a.poster-link', 'href');
  const title = nmTx(el, 'a.card-title') || nmAt(el, 'img.poster-image', 'alt') || null;
  const scoreRaw = nmTx(el, '.score-badge'), le = nmTx(el, '.card-last-episode strong');
  const meta = []; const cm = el.querySelector('.card-meta'); if (cm) cm.childNodes.forEach(n => { const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) meta.push(t); });
  return {
    title, slug: nmSlugOf(href), poster: nmUnwrap(nmAt(el, 'img.poster-image', 'src')), format: nmTx(el, '.format-badge') || null,
    score: scoreRaw ? (parseFloat(scoreRaw) || scoreRaw) : null, status: nmTx(el, '.ongoing-badge') || 'COMPLETED', latest: le ? (parseInt(le, 10) || le) : null,
    updated: nmTx(el, '.card-updated time') || null, meta
  };
}
function nmPager(d) {
  let max = 1, cur = 1;
  d.querySelectorAll('a[href*="page="]').forEach(a => {
    const h = a.getAttribute('href') || '', m = h.match(/[?&]page=(\d+)/);
    if (m) { max = Math.max(max, +m[1]); if (a.getAttribute('aria-current') === 'page' || a.classList.contains('is-active') || a.classList.contains('active')) cur = +m[1]; }
  });
  const at = nmTx(d, '[aria-current="page"], .pagination .is-active, .pagination .active'); if (/^\d+$/.test(at)) cur = +at;
  return { cur, max };
}
const nmChunks = html => { const out = [], re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g; let m; while ((m = re.exec(html)) !== null) { try { out.push(JSON.parse('"' + m[1] + '"')); } catch (e) { /* lewati */ } } return out.join(''); };
function nmBalanced(str, st) {
  const open = str[st], close = open === '[' ? ']' : '}'; let depth = 0, inS = false, esc2 = false;
  for (let i = st; i < str.length; i++) {
    const ch = str[i];
    if (esc2) { esc2 = false; continue; }
    if (ch === '\\' && inS) { esc2 = true; continue; }
    if (ch === '"') { inS = !inS; continue; }
    if (!inS) { if (ch === open) depth++; else if (ch === close) { depth--; if (depth === 0) return str.slice(st, i + 1); } }
  }
  return null;
}

async function nmHome(fresh) {
  const d = nmDoc((await nmFetch(NM_BASE + '/', { fresh })).text), hero = d.querySelector('section.hero');
  let spot = null;
  if (hero) {
    const hh = nmAt(hero, 'a[href*="-sub-indo"]', 'href');
    spot = { title: nmTx(hero, 'h1'), slug: nmSlugOf(hh), poster: nmUnwrap(nmAt(hero, 'img', 'src')), desc: nmTx(hero, 'p') };
    if (!spot.slug) spot = null;
  }
  const grab = sel => { const b = d.querySelector(sel); return b ? [...b.querySelectorAll('article.anime-card')].map(nmCard) : []; };
  let latest = grab('div[hidden][id="S:2"]'); const rec = grab('div[hidden][id="S:3"]');
  if (!latest.length && !rec.length) latest = [...d.querySelectorAll('article.anime-card')].map(nmCard);
  return { spot, latest: latest.filter(x => x.slug), rec: rec.filter(x => x.slug) };
}
async function nmList(url, fresh) {
  const d = nmDoc((await nmFetch(url, { fresh })).text);
  const total = nmTx(d, '.results-heading strong');
  return { list: [...d.querySelectorAll('article.anime-card')].map(nmCard).filter(x => x.slug), pg: nmPager(d), total: total ? parseInt(total, 10) || 0 : 0 };
}
async function nmGenres(fresh) {
  const d = nmDoc((await nmFetch(NM_BASE + '/genre/', { fresh })).text), out = [], seen = new Set();
  d.querySelectorAll('a[href*="/category/"]').forEach(a => {
    const href = a.getAttribute('href') || '', slug = href.replace(/^.*\/category\//, '').replace(/\/+$/, '');
    if (!slug || seen.has(slug)) return; seen.add(slug);
    const raw = nmTx(a), m = raw.match(/^(?:\d+\s*)?(.+?)\s*([\d.,]+)\s*post anime/i);
    out.push({ slug, name: m ? m[1].trim() : raw.replace(/^\d+/, '').replace(/#$/, '').trim(), n: m ? parseInt(m[2].replace(/[.,]/g, ''), 10) : null });
  });
  return out;
}
async function nmDetail(slug, fresh) {
  const url = NM_BASE + '/' + slug + '/', html = (await nmFetch(url, { fresh })).text, d = nmDoc(html);
  const title = nmTx(d, 'h1') || null;
  const poster = nmUnwrap(nmAt(d, '.post-poster img, .poster img, aside img', 'src')) || nmAt(d, 'meta[property="og:image"]', 'content');
  const info = []; d.querySelectorAll('dl div').forEach(el => { const k = nmTx(el, 'dt'), v = nmTx(el, 'dd'); if (k && v) info.push([k, v]); });
  const gen = [], sg = new Set();
  d.querySelectorAll('a[href*="/category/"]').forEach(a => { const g = (a.getAttribute('href') || '').replace(/^.*\/category\//, '').replace(/\/+$/, ''); if (g && !sg.has(g)) { sg.add(g); gen.push({ slug: g, name: nmTx(a) }); } });
  const syn = nmTx(d, '.synopsis-block .rich-content') || nmAt(d, 'meta[name="description"]', 'content') || '';
  const rsc = nmChunks(html); let rating = null, raw = [];
  const ri = rsc.indexOf('"initial":{"score":'); if (ri !== -1) { const js = nmBalanced(rsc, ri + 10); if (js) { try { rating = JSON.parse(js); } catch (e) { /* abaikan */ } } }
  const li = rsc.indexOf('"links":['); if (li !== -1) { const js = nmBalanced(rsc, li + 8); if (js) { try { raw = JSON.parse(js); } catch (e) { /* abaikan */ } } }
  const map = new Map();
  for (const it of raw) {
    const k = it.episode != null ? it.episode : 0;
    const kind = it.kind || 'episode', et = it.episodeType && it.episodeType !== '$undefined' ? it.episodeType : null, key = k + '|' + kind + '|' + (et || '');
    if (!map.has(key)) map.set(key, { episode: k, kind, type: et, sources: [] });
    map.get(key).sources.push({ q: it.quality || '', prov: it.provider || '', label: it.label || '', play: it.playUrl ? nmAbs(it.playUrl) : null, dl: it.url ? nmAbs(it.url) : null });
  }
  const eps = [...map.values()].sort((a, b) => ((+a.episode > 0 ? +a.episode : 1e9) - (+b.episode > 0 ? +b.episode : 1e9)));
  eps.forEach(e => e.sources.sort((a, b) => (parseInt(b.q, 10) || 0) - (parseInt(a.q, 10) || 0)));
  const jd = info.find(x => /^judul$/i.test(x[0]));
  return { slug, url, title: (jd && jd[1]) || title || slug, poster, info, genres: gen, synopsis: syn, rating, eps };
}
async function nmStream(pathOrUrl) {
  const url = nmAbs(pathOrUrl), d = nmDoc((await nmFetch(url)).text), pl = d.querySelector('#player');
  const src = pl ? pl.getAttribute('data-src') : null, orig = pl ? pl.getAttribute('data-original-url') : null, ifr = nmAt(d, 'iframe', 'src');
  const mode = pl ? (pl.getAttribute('data-mode') || '') : '';
  const link = src || ifr || orig || null;
  const dl = nmAt(d, 'a.player-link[href*="/download/"]', 'href');
  return { page: url, link: link ? nmAbs(link) : null, embed: !!link && (!src || /embed|iframe/i.test(mode)), mode, dl: dl ? nmAbs(dl) : null };
}
async function nmDirect(path) {    // alamat file akhir (HEAD mengikuti redirect tanpa mengunduh file)
  const j = await scrapeFetch({ url: nmAbs(path), method: 'HEAD', headers: NM_HDR });
  return j.url && /^https?:\/\//.test(j.url) && j.status < 400 ? j.url : null;
}

/* ---------- tampilan: bagian kecil ---------- */
const nmBack = '<a class="back" href="#nimegami">Nimegami</a>';
const nmHref = (...p) => '#nimegami/' + p.map(encodeURIComponent).join('/');
function nmPoster(src, judul, badge, st) {
  return `<span class="an-poster"><i>${esc(String(judul || '?').trim().slice(0, 1).toUpperCase())}</i>${src ? `<img class="an-pi" src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.add('ok')" onerror="this.remove()">` : ''}${badge ? `<em>${esc(badge)}</em>` : ''}${st ? `<u>${esc(st)}</u>` : ''}</span>`;
}
const nmCardHtml = a => `<a class="an-card" href="${nmHref('a', a.slug)}">${nmPoster(a.poster, a.title, a.latest != null ? 'Eps ' + a.latest : (a.format || ''), a.status && a.status !== 'COMPLETED' ? a.status : '')}<b class="an-t">${esc(a.title)}</b><span class="an-m">${esc([a.format, a.score != null ? '★ ' + a.score : ''].filter(Boolean).join(' · ') || (a.meta[0] || ''))}</span></a>`;
const nmGrid = (l, kosong) => l.length ? `<div class="an-grid">${l.map(nmCardHtml).join('')}</div>` : `<p class="note">${esc(kosong || 'Tidak ada hasil.')}</p>`;
const nmSearchBox = q => `<form class="an-search" id="nmQ" role="search"><input type="search" id="nmQi" placeholder="Cari anime…" value="${esc(q || '')}" aria-label="Cari anime" enterkeyhint="search" autocomplete="off"><button class="btn" type="submit">Cari</button></form>`;
function nmNav(active) {
  const t = [['', 'Beranda'], ['k/anime', 'Anime'], ['k/movie', 'Movie'], ['k/top', 'Terbaik'], ['genre', 'Genre'], ['fav', '⭐ Favorit']];
  if (typeof window.kzSub === 'function') window.kzSub('nimegami').forEach(x => t.push(['kz/' + x.slug, (x.ikon || '') + ' ' + x.nama]));
  return `<div class="an-chips nm-chips" role="navigation">${t.map(([k, n]) => `<a class="an-chip" href="#nimegami${k ? '/' + k : ''}"${active === k ? ' aria-pressed="true"' : ''}>${esc(n)}</a>`).join('')}</div>`;
}
const nmPagerHtml = (pg, mk) => pg.max > 1 ? `<div class="nm-pager">${pg.cur > 1 ? `<a class="btn" href="${mk(pg.cur - 1)}">‹ Sebelumnya</a>` : '<span></span>'}<span>Hal ${pg.cur} / ${pg.max}</span>${pg.cur < pg.max ? `<a class="btn" href="${mk(pg.cur + 1)}">Berikutnya ›</a>` : '<span></span>'}</div>` : '';
const nmLoad = (t) => { app.innerHTML = `<p class="note">${esc(t || 'Memuat…')}</p>`; };
function nmError(e, retry) {
  const m = e && e.message ? e.message : String(e);
  app.innerHTML = `${nmBack}<section class="notice"><h2>Gagal memuat</h2><p>${esc(m)}</p><p><small>Kalau berulang: pastikan Edge Function <code>scrape-fetch</code> sudah terpasang (README bagian X) dan nimegami.id bisa dibuka.</small></p><p><button type="button" class="btn" id="nmRetry">Coba lagi</button></p></section>`;
  const b = $('#nmRetry'); if (b) b.onclick = () => { nmMem.clear(); (retry || (() => viewNimegami(location.hash)))(); };
}
function nmBindSearch() {
  const f = $('#nmQ'); if (!f) return;
  f.onsubmit = e => { e.preventDefault(); const q = $('#nmQi').value.trim(); if (q) location.hash = nmHref('cari', q); };
}
const nmEpName = e => e.kind && e.kind !== 'episode' ? (e.type || e.kind) : (+e.episode > 0 ? 'Eps ' + e.episode : (e.type || 'Full'));
const nmSrcName = s => [s.q, s.prov, s.label && s.label !== s.q && s.label !== s.prov ? s.label : ''].filter(Boolean).join(' · ') || 'Sumber';

/* ---------- halaman ---------- */
async function nmViewHome() {
  const tk = nmTok; nmLoad();
  let H; try { H = await nmHome(); } catch (e) { if (tk === nmTok) nmError(e); return; }
  if (tk !== nmTok) return;
  const lt = nmLtGet();
  const ltCard = x => { const pct = x.dur > 0 ? Math.min(100, Math.round(x.t / x.dur * 100)) : 0; return `<a class="an-card" href="${nmHref('p', x.slug, x.ei, x.si)}">${nmPoster(x.poster, x.title, x.epn)}<span class="an-bar"><span style="width:${pct}%"></span></span><b class="an-t">${esc(x.title)}</b><span class="an-m">Lanjut tonton</span></a>`; };
  app.innerHTML = `<div class="an-head"><h1>Nimegami</h1></div>${nmSearchBox('')}${nmNav('')}
    ${H.spot ? `<a class="an-hero" href="${nmHref('a', H.spot.slug)}">${H.spot.poster ? `<img class="an-pi" src="${esc(H.spot.poster)}" alt="" referrerpolicy="no-referrer" decoding="async" onload="this.classList.add('ok')" onerror="this.remove()">` : ''}<span class="an-hero-t"><small>Sorotan</small><strong>${esc(H.spot.title)}</strong><span class="nm-clip">${esc(H.spot.desc)}</span></span></a>` : ''}
    ${lt.length ? `<section class="an-sec"><div class="an-sec-h"><h2>Lanjut tonton</h2></div><div class="an-row">${lt.map(ltCard).join('')}</div></section>` : ''}
    <section class="an-sec"><div class="an-sec-h"><h2>Rilis terbaru</h2><a href="#nimegami/k/anime">Semua ›</a></div>${nmGrid(H.latest, 'Belum ada data.')}</section>
    ${H.rec.length ? `<section class="an-sec"><div class="an-sec-h"><h2>Rekomendasi</h2></div><div class="an-row">${H.rec.map(nmCardHtml).join('')}</div></section>` : ''}
    <p class="note"><small>Data dari nimegami.id. Favorit dan Lanjut tonton disimpan di perangkat ini.</small></p>`;
  nmBindSearch();
}
async function nmViewSearch(q, page) {
  const tk = nmTok; nmLoad('Mencari…'); document.title = 'Cari: ' + q;
  let R; try { R = await nmList(NM_BASE + '/anime/?q=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : '')); } catch (e) { if (tk === nmTok) nmError(e); return; }
  if (tk !== nmTok) return;
  app.innerHTML = `${nmBack}<div class="an-head"><h1>Cari</h1></div>${nmSearchBox(q)}<p class="note">${R.total || R.list.length} hasil untuk “${esc(q)}”</p>${nmGrid(R.list, 'Tidak ada hasil.')}${nmPagerHtml(R.pg, p => nmHref('cari', q, p))}`;
  nmBindSearch();
}
const NM_KAT = { anime: ['Anime', p => NM_BASE + '/anime/?sort=updated' + (p > 1 ? '&page=' + p : '')], movie: ['Movie', p => NM_BASE + '/movie/' + (p > 1 ? '?page=' + p : '')], top: ['Terbaik', p => NM_BASE + '/anime-terbaik/' + (p > 1 ? '?page=' + p : '')] };
async function nmViewKatalog(tipe, page) {
  const tk = nmTok, K = NM_KAT[tipe] || NM_KAT.anime; nmLoad(); document.title = 'Nimegami · ' + K[0];
  let R; try { R = await nmList(K[1](page)); } catch (e) { if (tk === nmTok) nmError(e); return; }
  if (tk !== nmTok) return;
  app.innerHTML = `${nmBack}<div class="an-head"><h1>${K[0]}</h1></div>${nmSearchBox('')}${nmNav('k/' + (NM_KAT[tipe] ? tipe : 'anime'))}${nmGrid(R.list)}${nmPagerHtml(R.pg, p => nmHref('k', tipe, p))}`;
  nmBindSearch();
}
async function nmViewGenres() {
  const tk = nmTok; nmLoad(); document.title = 'Nimegami · Genre';
  let G; try { G = await nmGenres(); } catch (e) { if (tk === nmTok) nmError(e); return; }
  if (tk !== nmTok) return;
  app.innerHTML = `${nmBack}<div class="an-head"><h1>Genre</h1></div>${nmNav('genre')}<div class="an-chips">${G.map(g => `<a class="an-chip" href="${nmHref('g', g.slug)}">${esc(g.name)}${g.n ? ` <small>${g.n}</small>` : ''}</a>`).join('') || '<p class="note">Genre tidak terbaca.</p>'}</div>`;
}
async function nmViewGenre(slug, page) {
  const tk = nmTok; nmLoad(); document.title = 'Nimegami · ' + slug;
  let R; try { R = await nmList(NM_BASE + '/category/' + slug + '/' + (page > 1 ? '?page=' + page : '')); } catch (e) { if (tk === nmTok) nmError(e); return; }
  if (tk !== nmTok) return;
  app.innerHTML = `${nmBack}<div class="an-head"><h1 style="text-transform:capitalize">${esc(slug.replace(/-/g, ' '))}</h1></div>${nmNav('genre')}${nmGrid(R.list)}${nmPagerHtml(R.pg, p => nmHref('g', slug, p))}`;
}
function nmViewFav() {
  const a = nmLsGet('fav', []); document.title = 'Nimegami · Favorit';
  app.innerHTML = `${nmBack}<div class="an-head"><h1>Favorit</h1></div>${nmNav('fav')}${a.length ? `<div class="an-grid">${a.map(x => `<a class="an-card" href="${nmHref('a', x.slug)}">${nmPoster(x.poster, x.title)}<b class="an-t">${esc(x.title)}</b></a>`).join('')}</div>` : '<p class="note">Belum ada favorit. Buka sebuah anime lalu tekan ☆ Favorit.</p>'}`;
}

/* ---------- detail + daftar episode ---------- */
async function nmViewDetail(slug) {
  const tk = nmTok; nmLoad(); let D;
  try { D = await nmDetail(slug); } catch (e) { if (tk === nmTok) nmError(e); return; }
  if (tk !== nmTok) return;
  document.title = D.title;
  const lt = nmLtGet().find(x => x.slug === slug), r = D.rating, score = r && r.score != null ? r.score : null;
  const first = D.eps.findIndex(e => e.sources.some(s => s.play));
  const firstSi = first >= 0 ? Math.max(0, D.eps[first].sources.findIndex(s => s.play && /720/.test(s.q))) || D.eps[first].sources.findIndex(s => s.play) : 0;
  const epBtn = (e, i) => `<button type="button" class="an-epb${lt && lt.ei === i ? ' cur' : ''}" data-ei="${i}">${esc(nmEpName(e).replace(/^Eps /, ''))}<small>${e.sources.length} sumber</small></button>`;
  app.innerHTML = `${nmBack}
    <div class="an-det">${nmPoster(D.poster, D.title)}<div><h1>${esc(D.title)}</h1>
      ${score != null ? `<p class="nm-score">★ ${esc(score)}${r.votes ? ` <small>(${esc(r.votes)} suara)</small>` : ''}</p>` : ''}
      <div class="an-chips sm">${D.genres.map(g => `<a class="an-chip" style="cursor:pointer;text-decoration:none" href="${nmHref('g', g.slug)}">${esc(g.name)}</a>`).join('')}</div></div></div>
    <div class="nm-acts">
      ${first >= 0 ? `<a class="btn" href="${nmHref('p', slug, first, firstSi)}">▶ Mulai tonton</a>` : ''}
      ${lt ? `<a class="btn" href="${nmHref('p', lt.slug, lt.ei, lt.si)}">⏯ Lanjut ${esc(lt.epn || '')}</a>` : ''}
      <button type="button" class="btn" id="nmFav">${nmIsFav(slug) ? '★ Favorit' : '☆ Favorit'}</button></div>
    ${D.synopsis ? `<section class="an-sec"><h2 class="an-h2">Sinopsis</h2><p class="nm-syn" id="nmSyn">${esc(D.synopsis)}</p><button type="button" class="mini" id="nmSynB">Selengkapnya</button></section>` : ''}
    <section class="an-sec"><h2 class="an-h2">Episode <small>(${D.eps.length})</small></h2>${D.eps.length ? `<div class="an-eps" id="nmEps">${D.eps.map(epBtn).join('')}</div><div id="nmSrc" class="nm-src"><p class="note">Pilih episode untuk melihat sumber tonton / unduh.</p></div>` : '<p class="note">Belum ada episode yang terbaca dari halaman ini. Coba “Buka di situs asli”.</p>'}</section>
    ${D.info.length ? `<section class="an-sec"><h2 class="an-h2">Info</h2><dl class="nm-info">${D.info.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>` : ''}
    <p><a class="mini" href="${esc(D.url)}" target="_blank" rel="noopener noreferrer">Buka di situs asli ↗</a></p>`;
  $('#nmFav').onclick = ev => { const on = nmFavToggle({ slug, title: D.title, poster: D.poster }); ev.currentTarget.textContent = on ? '★ Favorit' : '☆ Favorit'; };
  const sb = $('#nmSynB'); if (sb) sb.onclick = () => { const p = $('#nmSyn'); const o = p.classList.toggle('open'); sb.textContent = o ? 'Ringkas' : 'Selengkapnya'; };
  const panel = ei => {
    const e = D.eps[ei]; $('#nmEps').querySelectorAll('.an-epb').forEach(b => b.classList.toggle('on', +b.dataset.ei === ei));
    $('#nmSrc').innerHTML = `<h3 class="an-h3">${esc(nmEpName(e))}</h3>` + e.sources.map((s, si) => `<div class="nm-srow"><span>${esc(nmSrcName(s))}</span>${s.play ? `<a class="btn" href="${nmHref('p', slug, ei, si)}">▶ Tonton</a>` : ''}${s.dl || s.play ? `<button type="button" class="btn" data-dl="${esc(s.dl || '')}" data-pg="${esc(s.play || '')}">⬇ Unduh</button>` : ''}</div>`).join('') + '<p class="nm-dlst" id="nmDlSt" aria-live="polite"></p>';
  };
  const eb = $('#nmEps'); if (eb) { eb.onclick = ev => { const b = ev.target.closest('.an-epb'); if (b) panel(+b.dataset.ei); }; if (lt && D.eps[lt.ei]) panel(lt.ei); }
  $('#nmSrc') && ($('#nmSrc').onclick = ev => { const b = ev.target.closest('button[data-dl]'); if (b) nmUnduh(b.dataset.dl, b.dataset.pg, $('#nmDlSt'), b); });
}
/* unduh: cari alamat file akhir lalu tampilkan tombol buka (browser tidak boleh membuka tab otomatis setelah jeda jaringan) */
async function nmUnduh(dl, pg, st, btn) {
  const target = dl || pg; if (!target) return;
  if (btn) { btn.disabled = true; } st.textContent = 'Mencari link unduhan…';
  try {
    let u = null;
    try { u = await nmDirect(target); } catch (e) { u = null; }
    if (!u && dl && pg) { try { const s = await nmStream(pg); if (s.dl) u = await nmDirect(s.dl); } catch (e) { /* lanjut */ } }
    const link = u || nmAbs(target);
    st.innerHTML = `${u ? 'Link unduhan siap:' : 'Link langsung tidak ditemukan, buka halaman unduhan:'} <a class="btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Buka / Unduh ↗</a> <button type="button" class="mini" id="nmCp">Salin link</button>`;
    const c = $('#nmCp'); if (c) c.onclick = () => { try { navigator.clipboard.writeText(link); c.textContent = 'Tersalin ✓'; } catch (e) { c.textContent = 'Gagal menyalin'; } };
  } catch (e) { st.textContent = 'Gagal: ' + (e.message || e); }
  if (btn) btn.disabled = false;
}

/* ---------- pemutar ---------- */
function nmRefOff() { document.getElementById('nmRef') && document.getElementById('nmRef').remove(); }
window.addEventListener('hashchange', () => { if (!/^#nimegami\/p\//.test(location.hash)) nmRefOff(); });
async function nmViewPlayer(slug, ei, si) {
  const tk = nmTok; nmLoad('Menyiapkan pemutar…'); let D, S;
  try { D = await nmDetail(slug); } catch (e) { if (tk === nmTok) nmError(e); return; }
  if (tk !== nmTok) return;
  const E = D.eps[ei], src = E && E.sources[si];
  if (!E || !src) { app.innerHTML = `${nmBack}<section class="notice"><h2>Episode tidak ditemukan</h2><p><a class="btn" href="${nmHref('a', slug)}">Kembali ke ${esc(D.title)}</a></p></section>`; return; }
  const epn = nmEpName(E); document.title = D.title + ' · ' + epn;
  if (src.play) { try { S = await nmStream(src.play); } catch (e) { if (tk === nmTok) nmError(e, () => nmViewPlayer(slug, ei, si)); return; } if (tk !== nmTok) return; }
  const norm = D.eps.map((e, i) => ({ e, i })).filter(x => x.e.kind === 'episode' && +x.e.episode > 0), pos = norm.findIndex(x => x.i === ei);
  const pick = x => { let k = x.e.sources.findIndex(s => s.play && s.q && s.q === src.q); if (k < 0) k = x.e.sources.findIndex(s => s.play); return k < 0 ? null : nmHref('p', slug, x.i, k); };
  const prev = pos > 0 ? pick(norm[pos - 1]) : null, next = pos >= 0 && pos < norm.length - 1 ? pick(norm[pos + 1]) : null;
  const auto = nmPref('auto', '1') === '1', saved = nmLtGet().find(x => x.slug === slug && x.ei === ei) || null;
  if (!document.getElementById('nmRef')) { const m = document.createElement('meta'); m.name = 'referrer'; m.content = 'no-referrer'; m.id = 'nmRef'; document.head.appendChild(m); }
  const media = !S || !S.link ? '<div class="nm-noply"><p>Sumber ini tidak punya link putar langsung.</p></div>'
    : S.embed ? `<iframe class="nm-frame" id="nmFrame" src="${esc(S.link)}" allowfullscreen allow="autoplay; fullscreen; picture-in-picture" referrerpolicy="no-referrer"></iframe>`
      : `<video class="nm-video" id="nmV" src="${esc(S.link)}" controls playsinline preload="metadata" ${saved ? '' : 'autoplay'}></video>`;
  app.innerHTML = `<a class="back" href="${nmHref('a', slug)}">${esc(D.title)}</a>
    <div class="nm-player">${media}</div>
    <div class="an-pinfo"><h1>${esc(D.title)}</h1><p>${esc(epn)} · ${esc(nmSrcName(src))}</p></div>
    <div class="nm-acts">${prev ? `<a class="btn" href="${prev}">‹ Sebelumnya</a>` : ''}${next ? `<a class="btn" href="${next}">Berikutnya ›</a>` : ''}
      <button type="button" class="btn" id="nmDl">⬇ Unduh</button><a class="btn" href="${esc(S ? S.page : D.url)}" target="_blank" rel="noopener noreferrer">Situs asli ↗</a></div>
    ${next && S && !S.embed ? `<label class="nm-auto"><input type="checkbox" id="nmAuto" ${auto ? 'checked' : ''}> Putar episode berikutnya otomatis</label>` : ''}
    <p class="nm-dlst" id="nmDlSt" aria-live="polite"></p>
    ${E.sources.length > 1 ? `<h3 class="an-h3">Kualitas / sumber</h3><div class="an-chips">${E.sources.map((s, k) => s.play ? `<a class="an-chip" href="${nmHref('p', slug, ei, k)}"${k === si ? ' aria-pressed="true"' : ''}>${esc(nmSrcName(s))}</a>` : '').join('')}</div>` : ''}
    <div id="nmFb"></div>`;
  $('#nmDl').onclick = ev => nmUnduh(src.dl || (S && S.dl) || '', src.play || '', $('#nmDlSt'), ev.currentTarget);
  const au = $('#nmAuto'); if (au) au.onchange = () => nmPrefSet('auto', au.checked ? '1' : '0');
  const rec = (t, dur) => nmLtPut({ slug, title: D.title, poster: D.poster, ei, si, epn, t: Math.floor(t || 0), dur: Math.floor(dur || 0), ts: Date.now() });
  rec(saved ? saved.t : 0, saved ? saved.dur : 0);
  const v = $('#nmV'); if (!v) return;
  let last = 0, done = false;
  v.addEventListener('loadedmetadata', () => { if (saved && saved.t > 5 && saved.t < v.duration - 10) { try { v.currentTime = saved.t; } catch (e) { /* abaikan */ } } if (saved) v.play().catch(() => {}); });
  v.addEventListener('timeupdate', () => { if (Date.now() - last > 5000) { last = Date.now(); rec(v.currentTime, v.duration); } });
  v.addEventListener('pause', () => rec(v.currentTime, v.duration));
  v.addEventListener('ended', () => { if (done) return; done = true; rec(0, v.duration); const a = $('#nmAuto'); if (next && (!a || a.checked)) location.hash = next; });
  v.addEventListener('error', () => {
    const fb = $('#nmFb'); if (!fb || fb.innerHTML) return;
    fb.innerHTML = `<section class="notice"><h2>Video tidak bisa diputar langsung</h2><p>Sumber ini kemungkinan memblokir pemutaran dari website lain. Coba kualitas / sumber lain di atas, pemutar tertanam, atau unduh.</p><p class="nm-acts"><button type="button" class="btn" id="nmEmb">Pemutar tertanam</button><a class="btn" href="${esc(S.page)}" target="_blank" rel="noopener noreferrer">Buka di situs asli ↗</a></p></section>`;
    $('#nmEmb').onclick = () => { const w = document.querySelector('.nm-player'); w.innerHTML = `<iframe class="nm-frame" src="${esc(S.page)}" allowfullscreen allow="autoplay; fullscreen" referrerpolicy="no-referrer"></iframe>`; };
  });
}

/* ---------- router ---------- */
async function nmViewKz(slug) {
  app.innerHTML = `<a class="back" href="#">Menu utama</a><div class="an-head"><h1 class="an-logo">Nimegami</h1></div>${nmNav('kz/' + slug)}<div id="nmKz"><p class="note">Memuat…</p></div>`;
  let html;
  try { if (typeof window.kzMuat === 'function') await window.kzMuat(); html = await window.kzSubBody(slug); } catch (e) { html = '<section class="notice"><p>Tab tidak bisa dimuat.</p></section>'; }
  const b = document.getElementById('nmKz'); if (b && location.hash === '#nimegami/kz/' + slug) b.innerHTML = html;
}
async function viewNimegami(h) {
  nmTok++;
  if (!/^#nimegami\/p\//.test(h)) nmRefOff();
  document.title = 'Nimegami';
  if (typeof dmLogged === 'function' && !dmLogged()) {
    app.innerHTML = `<a class="back" href="#">Menu utama</a><div class="an-head"><h1>Nimegami</h1></div><section class="notice"><h2>Masuk dulu</h2><p>Nimegami memakai server scraper milik website ini, jadi hanya untuk yang sudah masuk akun.</p><p><button type="button" class="btn" id="nmLogin">Masuk / daftar</button></p></section>`;
    $('#nmLogin').onclick = () => { if (typeof loginGo === 'function') loginGo('Masuk atau daftar dulu untuk memakai Nimegami.'); else if (typeof needLogin === 'function') needLogin('Masuk atau daftar dulu untuk memakai Nimegami.'); };
    return;
  }
  if (typeof scrapeFetch !== 'function') { app.innerHTML = '<p class="note">Memuat…</p>'; return; }
  const p = h.replace(/^#nimegami\/?/, '').split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  const pg = n => Math.max(1, parseInt(n, 10) || 1);
  if (!p.length) return nmViewHome();
  if (p[0] === 'cari' && p[1]) return nmViewSearch(p[1], pg(p[2]));
  if (p[0] === 'k') return nmViewKatalog(NM_KAT[p[1]] ? p[1] : 'anime', pg(p[2]));
  if (p[0] === 'genre') return nmViewGenres();
  if (p[0] === 'g' && /^[\w-]+$/.test(p[1] || '')) return nmViewGenre(p[1], pg(p[2]));
  if (p[0] === 'fav') return nmViewFav();
  if (p[0] === 'kz' && /^[a-z0-9-]+$/.test(p[1] || '')) return nmViewKz(p[1]);
  if (p[0] === 'a' && /^[\w.-]+$/.test(p[1] || '')) return nmViewDetail(p[1]);
  if (p[0] === 'p' && /^[\w.-]+$/.test(p[1] || '')) return nmViewPlayer(p[1], Math.max(0, parseInt(p[2], 10) || 0), Math.max(0, parseInt(p[3], 10) || 0));
  return nmViewHome();
}
