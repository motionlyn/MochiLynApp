/* TEMPLATE VIRAL (v284; v286: akses lewat scrape-fetch kalau CORS memblokir + kotak "Buat dari link"): menu Home "Template Viral", halaman #templateviral. Tanpa SQL, tanpa login.
   Menjelajah & mencari template video Alight Motion / CapCut dari templateviral.web.id (API publik): sampul, judul, jumlah slot foto, durasi, pembuat.
   Tiap kartu: putar preview, "Buka template" (halaman aslinya), "Salin ID", dan "Salin perintah WA" (.tvexport <id> untuk bot WA: kirim fotomu, bot yang merender).
   Render (ekspor) sendiri dikerjakan di bot WA (plugin templateviral.js, perintah .tvhome .tvsearch .tvexport .tvmulti ...).
   Kalau browser memblokir permintaan ke templateviral.web.id (CORS), halaman menampilkan pesan + tombol buka situs aslinya.
   Memakai: app, esc (app.js), kabar (dialog.js). */
'use strict';

const TV = { list: [], q: '', app: '', next: 0, total: null, loading: false, err: '', seq: 0 };
const TV_BASE = 'https://templateviral.web.id';
const TV_PER = 20;
const tvCover = id => TV_BASE + '/api/t/' + encodeURIComponent(id) + '/cover';
const tvPrev = id => TV_BASE + '/api/t/' + encodeURIComponent(id) + '/preview';
const tvPage = id => TV_BASE + '/t/' + encodeURIComponent(id);


/* v286: akses API. Browser diblokir CORS oleh templateviral.web.id ("Failed to fetch"), jadi: coba langsung dulu, kalau gagal lewat Edge Function scrape-fetch
   (yang sama dipakai tab Scrape JS; sudah terpasang kalau Scrape JS jalan, tanpa deploy baru). Pilihan terakhir diingat selama halaman terbuka. */
const TV_EDGE = ((typeof cfg !== 'undefined' && cfg.SUPABASE_URL) || '') + '/functions/v1/scrape-fetch';
let TV_VIA = '';   // '' = belum tahu, 'direct', 'proxy'
async function tvViaProxy(pth, init) {
  const h = { 'Content-Type': 'application/json', apikey: (typeof cfg !== 'undefined' && cfg.SUPABASE_ANON_KEY) || '' };
  if (typeof isOwner === 'function' && isOwner() && typeof getToken === 'function') { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  let r;
  try {
    r = await fetch(TV_EDGE, { method: 'POST', headers: h, body: JSON.stringify({ token: (typeof tokenNow === 'function' ? tokenNow() : '') || '', url: TV_BASE + pth, method: init.method || 'GET', headers: Object.assign(init.body ? { 'content-type': 'application/json', accept: 'application/json' } : { accept: 'application/json' }, init.headers || {}), body: init.body }) });
  } catch (e) { throw new Error('tidak bisa menghubungi Edge Function scrape-fetch'); }
  if (r.status === 404) throw new Error('Edge Function scrape-fetch belum dipasang (README bagian X)');
  if (r.status === 401 || r.status === 403) throw new Error('scrape-fetch menolak (matikan Enforce JWT Verification)');
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('balasan scrape-fetch tidak dikenal');
  if (j.error) throw new Error('scrape-fetch: ' + j.error + (j.detail ? ' (' + j.detail + ')' : ''));
  let d = null; try { d = JSON.parse(j.body || ''); } catch (e) { /* bukan JSON */ }
  return { status: j.status, ok: j.status >= 200 && j.status < 300, data: d };
}
/* hasil: { status, ok, data } */
async function tvApi(pth, init) {
  init = init || {};
  if (TV_VIA !== 'proxy') {
    try {
      const r = await fetch(TV_BASE + pth, { method: init.method || 'GET', headers: init.body || init.headers ? Object.assign(init.body ? { 'content-type': 'application/json' } : {}, init.headers || {}) : undefined, body: init.body });
      const d = await r.json().catch(() => null);
      TV_VIA = 'direct';
      return { status: r.status, ok: r.ok, data: d };
    } catch (e) { if (TV_VIA === 'direct') throw e; }   // sebelumnya sukses langsung -> gagalnya bukan CORS
  }
  const r = await tvViaProxy(pth, init); TV_VIA = 'proxy'; return r;
}
/* "Buat dari link" (API: docs repo AomiXplorer/template-viral, tanpa login): TikTok -> POST /api/resolve-link {url} => {post, presets, external_links, scanned}, lalu link AM / CapCut-nya diimpor;
   Alight Motion -> POST /api/imports {url, source_post?} (+ Idempotency-Key) => 202 job {id, status, position, templates}; dipantau lewat GET /api/imports/:id sampai template / template_id muncul. */
const tvJenis = u => { let h = ''; try { h = new URL(u).hostname.toLowerCase(); } catch (e) { return ''; } return /(^|\.)tiktok\.com$/.test(h) ? 'TikTok' : /(^|\.)(alightcreative\.com|alightmotion\.com|alight\.link)$/.test(h) ? 'Alight Motion' : ''; };
const tvSleep = ms => new Promise(r => setTimeout(r, ms));
const tvErr = r => (r && r.data && (r.data.message || r.data.error)) || 'HTTP ' + (r && r.status);
const tvCuplik = d => { try { return JSON.stringify(d).slice(0, 400); } catch (e) { return ''; } };
const tvIdTpl = d => {
  if (!d || typeof d !== 'object') return null;
  const t0 = Array.isArray(d.templates) && d.templates[0] ? (typeof d.templates[0] === 'object' ? (d.templates[0].id ?? d.templates[0].templateId ?? d.templates[0].template_id) : d.templates[0]) : null;
  const t = d.templateId ?? d.template_id ?? (d.template && typeof d.template === 'object' ? d.template.id : d.template) ?? t0 ?? (d.result && (d.result.templateId ?? d.result.template_id ?? d.result.id)) ?? (d.item && d.item.id);
  return t != null && typeof t !== 'object' && String(t) ? String(t) : null;
};
function tvLinks(v, out, dep) { out = out || new Set(); dep = dep || 0; if (v == null || dep > 5) return out; if (typeof v === 'string') { (v.match(/https?:\/\/[^\s"'<>)\]]+/gi) || []).forEach(x => out.add(x.replace(/[.,;]+$/, ''))); } else if (Array.isArray(v)) v.forEach(x => tvLinks(x, out, dep + 1)); else if (typeof v === 'object') Object.values(v).forEach(x => tvLinks(x, out, dep + 1)); return out; }
const tvLinkTpl = d => { const ls = [...tvLinks(d)].filter(x => /alightcreative\.com|alightmotion\.com|alight\.link|capcut\.com/i.test(x)); return ls.find(x => /alight/i.test(x)) || ls[0] || null; };
async function tvPost(pth, link, extra) {
  let last = null; const idem = Math.random().toString(16).slice(2) + Date.now().toString(16);
  for (const f of ['url', 'link']) {
    last = await tvApi(pth, { method: 'POST', headers: { 'Idempotency-Key': idem }, body: JSON.stringify(Object.assign({ [f]: link }, extra || {})) });
    if (last.ok || (last.status !== 400 && last.status !== 422)) return last;
  }
  return last;
}
/* satu kali cek job -> { id, st, posisi } */
async function tvCekImport(jid) {
  const r = await tvApi('/api/imports/' + encodeURIComponent(jid));
  if (!r.ok || !r.data) throw new Error('Job ' + jid + ' belum bisa dibaca (' + tvErr(r) + ')');
  const d = r.data, st = String(d.status || d.state || '').toLowerCase();
  if (/fail|error|reject/.test(st)) throw new Error(d.error || d.message || 'Impor ditolak / gagal (' + st + ')');
  const id = tvIdTpl(d) || (/done|ready|success|complete|ok|published/.test(st) && d.id != null && String(d.id) !== String(jid) ? String(d.id) : null);
  return { id, st, posisi: d.position != null ? d.position : null };
}
async function tvPantau(jid, status) {
  const t0 = Date.now(); let last = { st: 'queued', posisi: null };
  while (Date.now() - t0 < 240000) {
    await tvSleep(5000);
    try { last = await tvCekImport(jid); } catch (e) { if (/gagal|ditolak/i.test(e.message)) throw e; continue; }
    if (status) status(last.st + (last.posisi != null ? ', antrean ke-' + last.posisi : ''));
    if (last.id) return last;
  }
  return last;
}
async function tvImpor(link, status, sumber) {
  const r = await tvPost('/api/imports', link, sumber ? { source_post: sumber } : null);
  if (!r.ok) throw new Error('Impor ditolak: ' + tvErr(r));
  const d = r.data || {}, id = tvIdTpl(d); if (id) return { id };
  const jid = d.id ?? d.jobId ?? d.job_id ?? d.key ?? (d.job && (d.job.id ?? d.job.key));
  if (jid == null) return { antre: true, raw: tvCuplik(d) };
  const h = await tvPantau(String(jid), status);
  if (h.id) return { id: h.id };
  return { antre: true, jid: String(jid), st: h.st || String(d.status || ''), posisi: h.posisi != null ? h.posisi : (d.position != null ? d.position : null) };
}
/* hasil: { id } siap | { antre:true, jid } masih antre di server */
async function tvBuatDariLink(link, status) {
  const jenis = tvJenis(link); if (!jenis) throw new Error('Hanya link TikTok atau Alight Motion.');
  if (jenis === 'Alight Motion') return tvImpor(link, status);
  const r = await tvPost('/api/resolve-link', link);
  if (!r.ok) throw new Error('resolve-link ditolak: ' + tvErr(r));
  const d = r.data || {}, ids = [];
  const walk = (v, dep) => { if (v == null || dep > 3) return; if (Array.isArray(v)) v.forEach(x => walk(x, dep + 1)); else if (typeof v === 'object') { const t = tvIdTpl(v); if (t) ids.push(t); Object.values(v).forEach(x => { if (x && typeof x === 'object') walk(x, dep + 1); }); } };
  walk(d.presets, 0);
  if (ids.length) return { id: ids[0] };
  const am = tvLinkTpl(d.external_links) || tvLinkTpl(d.presets) || tvLinkTpl({ t: d.post && d.post.title, d: d.post && (d.post.description || d.post.caption || d.post.desc) });
  if (am) return tvImpor(am, status, (d.post && d.post.url) || link);
  const nP = Array.isArray(d.presets) ? d.presets.length : 0, nE = Array.isArray(d.external_links) ? d.external_links.length : 0;
  throw new Error('Video TikTok itu tidak menyertakan link template Alight Motion / CapCut yang bisa dibaca situs (presets: ' + nP + ', external_links: ' + nE + '). Buka videonya, cari link template (komentar / bio / deskripsi), lalu tempel link alightcreative.com-nya langsung di sini.');
}

async function tvLoad(reset) {
  if (TV.loading) return;
  if (reset) { TV.list = []; TV.next = 0; TV.total = null; TV.err = ''; }
  TV.loading = true; TV.err = ''; const my = ++TV.seq; tvDraw();
  try {
    const qs = new URLSearchParams({ limit: String(TV_PER), offset: String(TV.next || 0) });
    if (TV.q.trim()) qs.set('q', TV.q.trim());
    if (TV.app) qs.set('app', TV.app);
    const res = await tvApi('/api/templates?' + qs);
    if (!res.ok || !res.data) throw new Error('HTTP ' + res.status);
    const d = res.data;
    if (my !== TV.seq) return;   // pencarian lebih baru sudah jalan
    const items = Array.isArray(d.items) ? d.items : [];
    const ada = new Set(TV.list.map(x => String(x.id)));
    items.forEach(x => { if (!ada.has(String(x.id))) TV.list.push(x); });
    TV.next = d.next != null ? Number(d.next) : null;
    if (d.counts && d.counts.all != null) TV.total = d.counts.all;
  } catch (e) {
    if (my !== TV.seq) return;
    TV.err = 'Tidak bisa memuat daftar template (' + (e && e.message ? e.message : e) + '). Situs sumber sedang bermasalah, atau Edge Function scrape-fetch belum aktif / kamu belum masuk.';
  } finally { if (my === TV.seq) { TV.loading = false; tvDraw(); } }
}

function tvCard(x, i) {
  const id = String(x.id);
  const meta = [x.app || null, x.ratio || null, x.slots != null ? x.slots + ' foto' : null, x.duration_s != null ? Math.round(x.duration_s) + ' dtk' : null].filter(Boolean).map(esc).join(' · ');
  const by = x.author || x.tiktokUsername || '';
  return `<div class="card tv-card" style="--d:${Math.min(i % TV_PER, 10) * 30}ms">
    <div class="tv-img" data-id="${esc(id)}"${x.preview ? ' data-prev="1"' : ''}><img src="${esc(tvCover(id))}" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">${x.preview ? '<button type="button" class="pr-play" data-play="' + esc(id) + '" aria-label="Putar preview">▶</button>' : ''}</div>
    <div class="pr-hd"><b>${esc(x.title || 'Template ' + id)}</b><span class="pr-no">${esc(id)}</span></div>
    <small class="tv-meta">${meta}${by ? '<br>oleh ' + esc(by) : ''}${x.tier && x.tier !== 'free' ? ' · ' + esc(x.tier) : ''}</small>
    <div class="pr-links">
      <button type="button" class="pr-b" data-render="${esc(id)}"><i>☁️</i>Render di panel</button>
      <a class="pr-b yt" href="${esc(tvPage(id))}" target="_blank" rel="noopener"><i>↗</i>Buka template</a>
      <button type="button" class="pr-b" data-cp="${esc('.tvexport ' + id)}"><i>💬</i>Salin perintah WA</button>
      <button type="button" class="pr-b" data-cp="${esc(id)}"><i>#</i>Salin ID</button>
    </div>
  </div>`;
}

function tvDraw() {
  const box = document.getElementById('tvList'); if (!box) return;
  const cnt = document.getElementById('tvCount');
  if (cnt) cnt.textContent = TV.list.length ? TV.list.length + (TV.total != null && !TV.q && !TV.app ? ' dari ' + TV.total : '') + ' template' : '';
  let h = TV.list.map(tvCard).join('');
  if (TV.loading) h += '<p class="note" style="grid-column:1/-1">Memuat…</p>';
  else if (TV.err) h += `<p class="note" style="grid-column:1/-1">${esc(TV.err)}<br><a class="pr-b" href="${TV_BASE}" target="_blank" rel="noopener" style="margin-top:8px;display:inline-flex">Buka templateviral.web.id</a></p>`;
  else if (!TV.list.length) h += '<p class="note" style="grid-column:1/-1">Tidak ada template ditemukan.</p>';
  else if (TV.next != null) h += '<div class="pr-more" style="grid-column:1/-1;text-align:center"><button type="button" class="btn" id="tvMore">Muat lagi</button></div>';
  box.innerHTML = h;
}

/* ---------- v317: render lewat cloud panel (antrean AMZ Clouds; memakai amzUpload dkk dari amzcloud.js) ---------- */
function tvCloudPasang() {
  const $t = id => document.getElementById(id), box = $t('tvBox');
  const pesan = t => { if (box.isConnected) $t('tvMsg').textContent = t; };
  const ikuti = async () => {
    if (TV.ikut === box) return; TV.ikut = box; box.hidden = false; $t('tvGas').disabled = true;
    let gagal = 0;
    while (box.isConnected && localStorage.getItem('tv:job')) {
      try {
        const id = +localStorage.getItem('tv:job'), r = await rpc('amz_cek', { p_token: tokenNow(), p_id: id }); gagal = 0;
        if (r.error) { localStorage.removeItem('tv:job'); pesan(amzErr(r)); }
        else if (r.status === 'baru') pesan(r.bot_online ? 'Menunggu giliran, antrean ke-' + (r.posisi || 1) : 'Menunggu server bot menyala…');
        else if (r.status === 'jalan') pesan((r.pesan || 'Memproses…') + ' (' + Math.round(r.persen || 0) + '%)');
        else {
          localStorage.removeItem('tv:job');
          if (r.status === 'selesai' && r.hasil && /^https:\/\//.test(r.hasil.url || '')) { pesan('Selesai ✓'); $t('tvHasil').innerHTML = amzHasilHtml(r.hasil); amzPasang($t('tvHasil'), r.hasil); }
          else pesan(r.status === 'batal' ? 'Dibatalkan.' : '❌ ' + (r.pesan || 'Gagal memproses.'));
        }
      } catch (e) { if (++gagal > 20) { pesan(amzNet(e)); break; } }
      await tvSleep(3000);
    }
    TV.ikut = null; if (box.isConnected) $t('tvGas').disabled = false;
  };
  $t('tvGas').onclick = async () => {
    if (!amzLogin()) return;
    const files = [...$t('tvFoto').files], id = TV.pilih, media = [];
    if (!files.length) return pesan('Pilih foto dulu.');
    $t('tvGas').disabled = true; $t('tvHasil').innerHTML = ''; AMZ.cancel = false;
    try {
      for (let i = 0; i < files.length; i++) {
        pesan(`Mengunggah foto ${i + 1}/${files.length}…`);
        const ext = /png/.test(files[i].type) ? 'png' : /webp/.test(files[i].type) ? 'webp' : 'jpg';
        media.push({ slot: i + 1, url: await amzUpload(files[i], `tv-${i + 1}-${Date.now()}.${ext}`, null, AMZ.tok) });
      }
      const r = await rpc('amz_kirim', { p_token: tokenNow(), p_aksi: 'gas', p_url: tvPage(id), p_opsi: { media } });
      if (r.error) pesan(amzErr(r)); else { localStorage.setItem('tv:job', String(r.id)); await ikuti(); }
    } catch (e) { pesan((e && e.userMsg) || amzNet(e)); }
    if (box.isConnected && !TV.ikut) $t('tvGas').disabled = false;
  };
  $t('tvStop').onclick = async () => {
    const id = +localStorage.getItem('tv:job'); if (!id) return;
    try { await rpc('amz_batal', { p_token: tokenNow(), p_id: id }); pesan('Membatalkan…'); } catch (e) { pesan(amzNet(e)); }
  };
  if (localStorage.getItem('tv:job')) ikuti();
}

function viewTemplateViral() {
  document.title = 'Template Viral';
  app.innerHTML = `<a class="back" href="#">Menu utama</a>
    <h1>Template Viral</h1>
    <p class="hint">Template video Alight Motion &amp; CapCut siap pakai (sumber: templateviral.web.id). Cari template, lihat preview, lalu <b>salin perintah WA</b> dan kirim ke bot WhatsApp: <code>.tvexport &lt;id&gt;</code> (kirim 1 foto / album) atau <code>.tvmulti &lt;id&gt;</code> (kirim foto satu per satu lalu <code>.tvgas</code>). Gratis, tanpa login.</p>
    <div class="pr-bar"><input id="tvUrl" type="url" placeholder="Buat dari link TikTok / Alight Motion…" autocomplete="off"><button type="button" class="btn" id="tvUrlGo">Buat</button></div>
    <p class="note" id="tvUrlRes" style="display:none"></p>
    <div class="pr-bar"><input id="tvQ" type="search" placeholder="Cari template…" value="${esc(TV.q)}" autocomplete="off"><small id="tvCount"></small></div>
    <div class="role-chips" id="tvApp">${[['', 'Semua'], ['alight-motion', 'Alight Motion'], ['capcut', 'CapCut']].map(([k, l]) => `<button type="button" class="role-chip${TV.app === k ? ' on' : ''}" data-app="${k}">${l}</button>`).join('')}</div>
    <section class="notice up-box" id="tvBox" hidden>
      <h2 id="tvJudul">Render di panel</h2>
      <input type="file" id="tvFoto" accept="image/jpeg,image/png,image/webp" multiple>
      <p class="hint">Pilih foto sesuai urutan slot. Ukuran dan fps mengikuti bawaan template.</p>
      <div class="up-row"><button type="button" class="btn" id="tvGas">Render</button><button type="button" class="mini" id="tvStop">Batalkan</button></div>
      <p class="note" id="tvMsg"></p><div id="tvHasil"></div>
    </section>
    <div id="tvList" class="tv-list"></div>`;
  tvCloudPasang();
  const go = document.getElementById('tvUrlGo'), res = document.getElementById('tvUrlRes'), inp = document.getElementById('tvUrl');
  const tulis = h => { res.style.display = ''; res.innerHTML = h; };
  res.onclick = async e => { const cp = e.target.closest('button[data-cp]'); if (!cp) return; try { await navigator.clipboard.writeText(cp.dataset.cp); if (typeof kabar === 'function') kabar('Disalin: ' + cp.dataset.cp); } catch (er) { window.prompt('Salin teks ini:', cp.dataset.cp); } };
  go.onclick = async () => {
    const link = (inp.value || '').trim();
    if (!/^https?:\/\//i.test(link)) { tulis('Tempel link yang diawali https://'); return; }
    if (!tvJenis(link)) { tulis('Link tidak dikenali. Pakai link TikTok atau Alight Motion.'); return; }
    go.disabled = true; tulis('Membuat template dari link ' + esc(tvJenis(link)) + '… (dikerjakan di server templateviral.web.id, bisa beberapa menit)');
    try {
      const hs = await tvBuatDariLink(link, st => tulis('Membuat template… (' + esc(st || 'diproses') + ')'));
      if (hs.antre) {
        tulis('Masih antre di server templateviral.web.id' + (hs.st ? ' (status: ' + esc(hs.st) + (hs.posisi != null ? ', antrean ke-' + esc(hs.posisi) : '') + ')' : '') + '. Template belum punya ID (menunggu giliran / review).' + (hs.jid ? '<div class="pr-links" style="margin-top:8px"><button type="button" class="pr-b" id="tvCekJob"><i>↻</i>Cek lagi</button><button type="button" class="pr-b" data-cp="' + esc('.tvurl cek ' + hs.jid) + '"><i>💬</i>Salin ID job (' + esc(hs.jid) + ')</button></div>' : ''));
        const cj = document.getElementById('tvCekJob');
        if (cj) cj.onclick = async () => { cj.disabled = true; try { const r2 = await tvCekImport(hs.jid); if (r2.id) { tulis('Template siap: <b>' + esc(r2.id) + '</b> — <a href="' + esc(tvPage(r2.id)) + '" target="_blank" rel="noopener">buka template</a>'); tvLoad(true); } else { tulis('Status: ' + esc(r2.st || '-') + (r2.posisi != null ? ', antrean ke-' + esc(r2.posisi) : '') + '. Belum jadi, coba lagi nanti.'); } } catch (e2) { tulis(esc(e2.message || e2)); } };
        return;
      }
      const id = hs.id;
      tulis(`Template siap: <b>${esc(id)}</b><div class="pr-links" style="margin-top:8px"><a class="pr-b yt" href="${esc(tvPage(id))}" target="_blank" rel="noopener"><i>↗</i>Buka template</a><button type="button" class="pr-b" data-cp="${esc('.tvexport ' + id)}"><i>💬</i>Salin perintah WA</button></div>`);
      tvLoad(true);
    } catch (e) { tulis(esc(e.message || e) + `<br><a class="pr-b" href="${TV_BASE}" target="_blank" rel="noopener" style="margin-top:8px;display:inline-flex">Buka templateviral.web.id</a>`); }
    finally { go.disabled = false; }
  };
  const q = document.getElementById('tvQ'); let t = null;
  q.oninput = e => { TV.q = e.target.value; clearTimeout(t); t = setTimeout(() => tvLoad(true), 450); };
  document.getElementById('tvApp').onclick = e => {
    const b = e.target.closest('button[data-app]'); if (!b) return;
    TV.app = b.dataset.app; document.querySelectorAll('#tvApp button').forEach(x => x.classList.toggle('on', x === b)); tvLoad(true);
  };
  document.getElementById('tvList').onclick = async e => {
    if (e.target.closest('#tvMore')) { tvLoad(false); return; }
    const rd = e.target.closest('button[data-render]');
    if (rd) { TV.pilih = rd.dataset.render; const b = document.getElementById('tvBox'); b.hidden = false; document.getElementById('tvJudul').textContent = 'Render template ' + TV.pilih; b.scrollIntoView({ behavior: 'smooth' }); return; }
    const pl = e.target.closest('button[data-play]');
    if (pl) {
      const wrap = pl.closest('.tv-img'); if (!wrap) return;
      wrap.innerHTML = `<video controls autoplay playsinline loop><source src="${esc(tvPrev(pl.dataset.play))}"><source src="${esc(tvPrev(pl.dataset.play) + '.mp4')}"></video>`;
      return;
    }
    const cp = e.target.closest('button[data-cp]');
    if (cp) {
      const txt = cp.dataset.cp;
      try { await navigator.clipboard.writeText(txt); if (typeof kabar === 'function') kabar('Disalin: ' + txt); }
      catch (er) { window.prompt('Salin teks ini:', txt); }
    }
  };
  if (!TV.list.length && !TV.loading) tvLoad(true); else tvDraw();
}
