/* GIRLFRIENDGPT (v300): menu Home "GirlfriendGPT", halaman #girlfriendgpt. Daftar / cari karakter dari https://www.gptgirlfriend.online (situs AI companion dewasa 18+, pihak ketiga).
   Ide, alamat situs dan pemilih elemen mengacu pada scraper GirlfriendGPT oleh IzzXd (saluran https://whatsapp.com/channel/0029VbDyL6d9RZAh3JjEM325).
   Browser tidak boleh membaca situs itu langsung (CORS), jadi HTML beranda diambil lewat Edge Function scrape-fetch (sama seperti Template Viral / Scrape JS; perlu login).
   Kalau karakter dirender di browser dan tidak ada di HTML awal, halaman menyarankan perintah bot WA .chi (memakai Chromium). Tanpa SQL.
   Memakai: app, esc (app.js), kabar (dialog.js). */
'use strict';

const GF = { list: [], q: '', loading: false, err: '', shown: 24 };
const GF_BASE = 'https://www.gptgirlfriend.online';
const GF_EDGE = ((typeof cfg !== 'undefined' && cfg.SUPABASE_URL) || '') + '/functions/v1/scrape-fetch';

async function gfHtml(url) {
  const h = { 'Content-Type': 'application/json', apikey: (typeof cfg !== 'undefined' && cfg.SUPABASE_ANON_KEY) || '' };
  if (typeof isOwner === 'function' && isOwner() && typeof getToken === 'function') { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  let r;
  try {
    r = await fetch(GF_EDGE, { method: 'POST', headers: h, body: JSON.stringify({ token: (typeof tokenNow === 'function' ? tokenNow() : '') || '', url, method: 'GET', headers: { accept: 'text/html,*/*', 'accept-language': 'en-US,en;q=0.8' } }) });
  } catch (e) { throw new Error('tidak bisa menghubungi Edge Function scrape-fetch'); }
  if (r.status === 404) throw new Error('Edge Function scrape-fetch belum dipasang (dipakai juga oleh Scrape JS)');
  if (r.status === 401 || r.status === 403) throw new Error('scrape-fetch menolak (matikan Enforce JWT Verification)');
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('balasan scrape-fetch tidak dikenal');
  if (j.error) throw new Error('scrape-fetch: ' + j.error + (j.detail ? ' (' + j.detail + ')' : ''));
  if (j.status >= 400) throw new Error('situs membalas HTTP ' + j.status);
  return j.body || '';
}
function gfParse(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), seen = new Set(), out = [];
  doc.querySelectorAll('a[href*="/character/"]').forEach(a => {
    let href; try { href = new URL(a.getAttribute('href'), GF_BASE).href; } catch (e) { return; }
    if (/\/create|\/chat\/?$/.test(href) || seen.has(href)) return;
    seen.add(href);
    const im = a.querySelector('img'), src = im ? (im.getAttribute('src') || im.getAttribute('data-src') || '') : '';
    let avatar = ''; try { avatar = src ? new URL(src, GF_BASE).href : ''; } catch (e) { /* abaikan */ }
    const slug = (href.split('/character/')[1] || '').replace(/\/+$/, '');
    out.push({ title: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) || slug, slug, url: href, avatar });
  });
  return out;
}
async function gfLoad(force) {
  if (GF.loading) return;
  if (GF.list.length && !force) { gfDraw(); return; }
  GF.loading = true; GF.err = ''; gfDraw();
  try {
    GF.list = gfParse(await gfHtml(GF_BASE));
    if (!GF.list.length) GF.err = 'Karakter tidak ada di HTML awal situs (dirender lewat JavaScript di browser). Pakai bot WA: .chi list / .chi <kata>, yang memakai Chromium.';
  } catch (e) { GF.err = 'Tidak bisa memuat daftar karakter (' + (e.message || e) + '). Pakai bot WA: .chi list / .chi <kata>.'; }
  GF.loading = false; gfDraw();
}
function gfCard(c, i) {
  return `<div class="card tv-card" style="--d:${Math.min(i % 12, 10) * 30}ms">
    <div class="tv-img">${c.avatar ? `<img src="${esc(c.avatar)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : ''}</div>
    <div class="pr-hd"><b>${esc(c.title)}</b></div>
    <small class="tv-meta">${esc(c.slug)}</small>
    <div class="pr-links">
      <a class="pr-b yt" href="${esc(c.url)}" target="_blank" rel="noopener"><i>↗</i>Buka karakter</a>
      <button type="button" class="pr-b" data-cp="${esc('.chi detail ' + c.slug)}"><i>💬</i>Salin perintah WA</button>
    </div>
  </div>`;
}
function gfDraw() {
  const box = document.getElementById('gfList'), cnt = document.getElementById('gfCount');
  if (!box) return;
  const q = GF.q.trim().toLowerCase(), hasil = q ? GF.list.filter(c => c.title.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q)) : GF.list;
  if (cnt) cnt.textContent = GF.list.length ? hasil.length + ' karakter' : '';
  if (GF.loading) { box.innerHTML = '<p class="note">Memuat daftar karakter…</p>'; return; }
  if (GF.err) { box.innerHTML = `<p class="note">${esc(GF.err)}</p><a class="pr-b" href="${GF_BASE}" target="_blank" rel="noopener" style="display:inline-flex;margin-top:8px">Buka gptgirlfriend.online</a>`; return; }
  if (!hasil.length) { box.innerHTML = '<p class="note">Tidak ada karakter yang cocok.</p>'; return; }
  box.innerHTML = hasil.slice(0, GF.shown).map(gfCard).join('') + (hasil.length > GF.shown ? '<button type="button" class="btn" id="gfMore" style="grid-column:1/-1">Muat lebih banyak</button>' : '');
}
function viewGirlfriendGPT() {
  document.title = 'GirlfriendGPT';
  app.innerHTML = `<a class="back" href="#">Menu utama</a>
    <h1>GirlfriendGPT</h1>
    <p class="hint">Daftar karakter dari <b>gptgirlfriend.online</b> — layanan AI companion <b>dewasa (18+)</b> milik pihak ketiga. Halaman ini hanya menampilkan daftar publiknya. Di bot WA: <code>.chi list</code>, <code>.chi &lt;kata&gt;</code>, <code>.chi detail &lt;nomor&gt;</code>. Perlu login (daftar diambil lewat server).</p>
    <div class="pr-bar"><input id="gfQ" type="search" placeholder="Cari karakter…" value="${esc(GF.q)}" autocomplete="off"><small id="gfCount"></small><button type="button" class="btn" id="gfRef">Muat ulang</button></div>
    <div id="gfList" class="tv-list"></div>`;
  let t = null;
  document.getElementById('gfQ').oninput = e => { GF.q = e.target.value; GF.shown = 24; clearTimeout(t); t = setTimeout(gfDraw, 200); };
  document.getElementById('gfRef').onclick = () => gfLoad(true);
  document.getElementById('gfList').onclick = async e => {
    if (e.target.closest('#gfMore')) { GF.shown += 24; gfDraw(); return; }
    const cp = e.target.closest('button[data-cp]'); if (!cp) return;
    try { await navigator.clipboard.writeText(cp.dataset.cp); if (typeof kabar === 'function') kabar('Disalin: ' + cp.dataset.cp); } catch (er) { window.prompt('Salin teks ini:', cp.dataset.cp); }
  };
  gfLoad(false);
}
