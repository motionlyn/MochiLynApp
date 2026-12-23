/* SCRAPE + STREAM (v246): tab di ☰ > Fitur, tepat di bawah "Scrape JS". Dialog layar penuh.
   - Scrape: tempel link halaman daftar > bot di panel Pterodactyl (scrapestream-bot/) mendeteksi daftar otomatis (judul, link, gambar), mengikuti halaman berikutnya.
   - Stream: tekan ▶ Stream di item (atau "Stream link ini"): bot membuka halaman, menekan play, menangkap link .m3u8 / .mp4 / embed, lalu video DIPUTAR LANGSUNG di sini (hls.js) lewat proxy
     dengan Referer yang benar. Jalur proxy: (1) server di panel kalau Owner mengisi alamat https-nya, (2) Edge Function ss-proxy sebagai cadangan, (3) putar langsung tanpa proxy (opsi manual).
   - Owner (di dialog yang sama): token bot, jatah harian, mesin, alamat proxy, spek panel, antrean, log.
   Pekerjaan berjalan di server: kalau dialog ditutup saat berjalan, buka lagi, pekerjaan terakhir dilanjutkan dipantau.
   Memakai: app, esc, $, rpc, isOwner, tokenNow, dlg (app.js), dmLogged (dm.js), needLogin, kabar, konfirm (dialog.js). Database: scrapestream-setup.sql. */
'use strict';

const SS = { tok: 0, st: null, items: [], shown: 0, ua: 'hp', busy: false, job: null, izin: null, base: null, pl: null, hls: null, own: null, ownBuilt: false, ownTok: 0, msgT: 0, stT: 0, ownT: 0, filter: '' };
const SS_ERR = {
  belum_masuk: 'Masuk dulu dengan akun Chat untuk memakai Scrape + Stream.', ditutup: 'Scrape + Stream sedang ditutup oleh Owner.', bot_mati: 'Bot panel sedang offline. Coba lagi nanti.',
  link_tidak_valid: 'Link tidak valid (harus diawali http:// atau https://).', link_tidak_aman: 'Link ke alamat lokal tidak diizinkan.', terlalu_banyak: 'Kamu masih punya 3 proses berjalan. Tunggu salah satunya selesai.',
  antrean_penuh: 'Antrean penuh, coba lagi sebentar.', terlalu_cepat: 'Terlalu banyak permintaan. Tunggu beberapa menit.', opsi_tidak_valid: 'Pilihan tidak valid.', jenis_tidak_valid: 'Jenis tidak valid.',
  bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', token_belum_dibuat: 'Buat token bot dulu (bagian "Sambungkan panel").', sudah_antre: 'Perintah itu sudah diantrekan, tunggu bot memprosesnya.', aksi_tidak_valid: 'Aksi tidak valid.',
  harian_tidak_valid: 'Jatah harian di luar batas (scrape 0 - 1000, stream 0 - 2000; 0 = tanpa batas).', hal_tidak_valid: 'Halaman maksimal harus 1 - 20.', detik_tidak_valid: 'Batas waktu harus 30 - 900 detik.',
  proxy_tidak_valid: 'Alamat proxy harus diawali https:// (contoh https://stream.domainmu.com), tanpa spasi.', tidak_ada: 'Pekerjaan tidak ditemukan.'
};
const ssErr = r => r.error === 'batas_harian' ? `Jatah ${r.harian} per 24 jam sudah habis. Coba lagi sekitar ${r.ulang_menit} menit lagi.`
  : r.error === 'diblokir' ? `Akunmu diblokir sementara. Sisa sekitar ${r.sisa} menit.` : (SS_ERR[r.error] || ('Gagal: ' + r.error));
const ssNet = e => { const t = String((e && e.message) || e); return /ss_status|ss_kirim|ss_cek|ss_owner|ss_izin|PGRST202|Could not find the function|404/.test(t) ? 'Fungsi database belum ada. Jalankan scrapestream-setup.sql di Supabase > SQL Editor.' : 'Koneksi bermasalah. Coba lagi.'; };
const ssWait = ms => new Promise(r => setTimeout(r, ms));
const ssJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };
const ssLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };
const ssHttp = u => /^https?:\/\/[^\s]+$/i.test(String(u || ''));
const ssBuka = () => { const d = document.getElementById('ssDlg'); return !!(d && d.open); };

function ssMsg(t, bad) { const el = $('#ssMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; }

/* ---------- buka dialog ---------- */
function ssOpen() {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk memakai Scrape + Stream.');
  SS.tok++; const my = SS.tok;
  const saved = (() => { try { return JSON.parse(ssLS('ss_form') || '{}'); } catch (e) { return {}; } })();
  const d = dlg('ssDlg', `<div class="dm-top"><button type="button" class="chat-x" id="ssX" aria-label="Kembali">←</button><strong>Scrape + Stream</strong></div>
  <div class="dm-main"><div class="dm-pane" id="ssPane">
    <div id="ssSt"></div>
    <div class="notice wa-card ss-form">
      <label class="fld">Link halaman<input id="ssUrl" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://contoh.com/daftar-film"></label>
      <div class="md-grid2">
        <label class="fld">Jumlah halaman<select id="ssPages"></select></label>
        <label class="fld">Mesin<select id="ssMode"><option value="auto">Otomatis</option><option value="browser">Browser (Chromium)</option><option value="ringan">Ringan (tanpa browser)</option></select></label>
        <label class="fld">Tampil sebagai<select id="ssUa"><option value="hp">HP (Android)</option><option value="pc">PC (desktop)</option></select></label>
      </div>
      <div class="row wa-row"><button type="button" class="btn" id="ssGo">Scrape daftar</button><button type="button" class="btn ghost" id="ssGoStream">▶ Stream link ini</button></div>
      <p class="hint">Scrape = ambil daftar (judul, link, gambar) dari halaman. "Stream link ini" = link halaman nonton / embed langsung, bot mencari video-nya lalu diputar di bawah.</p>
    </div>
    <div id="ssProg" class="ss-prog" hidden><div class="md-bar"><span id="ssProgB"></span></div><div class="row wa-row"><small id="ssProgT" class="hint"></small><button type="button" class="mini" id="ssBatal">Batal</button></div></div>
    <p id="ssMsg" class="hint" aria-live="polite"></p>
    <div id="ssPlBox"></div>
    <div id="ssTools" class="ss-tools" hidden>
      <input id="ssFilter" type="search" placeholder="Cari di hasil…" autocomplete="off"><span id="ssCount" class="hint"></span>
      <button type="button" class="mini" id="ssCopyJ">Salin JSON</button><button type="button" class="mini" id="ssCsv">Unduh CSV</button>
    </div>
    <div id="ssList"></div><div id="ssApi"></div><div id="ssOwn"></div>
  </div></div>`, 'dm');
  d.onDlgClose = ssTutup;
  $('#ssX').onclick = () => d.close();
  $('#ssUrl').value = saved.url || ''; $('#ssMode').value = saved.mode || 'auto'; $('#ssUa').value = saved.ua || 'hp';
  $('#ssUrl').addEventListener('keydown', e => { if (e.key === 'Enter') $('#ssGo').click(); });
  $('#ssGo').onclick = () => ssScrape();
  $('#ssGoStream').onclick = () => { const u = ssUrlIn(); if (u) ssStreamDari(u, ''); };
  $('#ssBatal').onclick = ssBatalkan;
  $('#ssFilter').oninput = e => { SS.filter = e.target.value.trim().toLowerCase(); SS.shown = 0; ssRenderList(); };
  $('#ssCopyJ').onclick = async () => { await ssSalin(JSON.stringify(SS.items, null, 2)); ssMsg('JSON tersalin.'); };
  $('#ssCsv').onclick = ssCsv;
  $('#ssList').onclick = e => {
    const b = e.target.closest('[data-ss]'); if (!b) return;
    const it = SS.items[+b.dataset.i]; if (!it) return;
    if (b.dataset.ss === 'play') ssStreamDari(it.link, it.title);
    else if (b.dataset.ss === 'more') { SS.shown += 120; ssRenderList(); }
  };
  ssIsiPages(saved.pages);
  SS.items = []; SS.pl = null; ssRenderList(); ssStatus(my); ssStLoop(my);
  if (isOwner()) ssOwnInit();
  const j = (() => { try { return JSON.parse(ssLS('ss_job') || 'null'); } catch (e) { return null; } })();
  if (j && j.id && Date.now() - j.t < 15 * 60000) { SS.busy = true; ssBusyUi(true); ssMsg('Melanjutkan pekerjaan terakhir…'); ssIkuti(j.id, j.jenis, my, j.judul || '').then(h => ssTerima(j.jenis, h, j.judul || ''), e => ssGagal(e)).finally(() => { if (my === SS.tok) { SS.busy = false; ssBusyUi(false); } }); }
}
function ssTutup() {
  SS.tok++; SS.busy = false; ssPlStop(); SS.pl = null; clearTimeout(SS.stT); clearTimeout(SS.ownT); SS.ownBuilt = false; SS.own = null;
}
function ssIsiPages(pilih) {
  const mak = (SS.st && SS.st.maks_hal) || 10; const op = [1, 2, 3, 5, 10, 15, 20].filter(n => n <= mak); if (!op.includes(mak)) op.push(mak);
  const s = $('#ssPages'); if (!s) return; const cur = +pilih || +s.value || 3;
  s.innerHTML = op.map(n => `<option value="${n}">${n} halaman</option>`).join(''); s.value = op.includes(cur) ? cur : (op.includes(3) ? 3 : op[0]);
}
function ssUrlIn() {
  let u = ($('#ssUrl').value || '').trim();
  if (u && !/^https?:\/\//i.test(u) && /^[\w-]+(\.[\w-]+)+(\/|$|\?)/.test(u)) u = 'https://' + u;
  if (!ssHttp(u)) { ssMsg('Isi link halaman yang valid (diawali http:// atau https://).', true); $('#ssUrl').focus(); return ''; }
  $('#ssUrl').value = u; return u;
}
function ssSimpanForm() { ssLS('ss_form', JSON.stringify({ url: ($('#ssUrl') || {}).value || '', pages: +$('#ssPages').value, mode: $('#ssMode').value, ua: $('#ssUa').value })); }
const ssSalin = async t => {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* cadangan */ }
  const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* abaikan */ } a.remove(); return ok;
};

/* ---------- status bot ---------- */
async function ssStatus(my) {
  try { const r = await rpc('ss_status', { p_token: tokenNow() }); if (my !== SS.tok) return; SS.st = r; ssPaintSt(); ssIsiPages(); }
  catch (e) { if (my === SS.tok) { const el = $('#ssSt'); if (el && !SS.st) el.innerHTML = '<p class="err">' + esc(ssNet(e)) + '</p>'; } }
}
function ssStLoop(my) { clearTimeout(SS.stT); SS.stT = setTimeout(async () => { if (my !== SS.tok || !ssBuka()) return; if (!document.hidden) await ssStatus(my); ssStLoop(my); }, 10000); }
function ssPaintSt() {
  const s = SS.st, el = $('#ssSt'); if (!el || !s) return;
  const ok = s.bot_online && s.aktif !== false;
  const lim = [];
  if (!s.owner && s.harian > 0) lim.push(`scrape ${s.terpakai}/${s.harian}`);
  if (!s.owner && s.harian_stream > 0) lim.push(`stream ${s.terpakai_stream}/${s.harian_stream}`);
  const jalur = s.proxy_url ? 'server panel' : (s.edge ? 'Edge Function' : 'langsung (tanpa proxy)');
  el.innerHTML = `<div class="wa-badge ${s.bot_online ? 'wa-ok' : ''}"><i></i><b>${!s.siap ? 'Belum disambungkan ke panel' : s.bot_online ? 'Bot online' : 'Bot offline'}</b></div>
    <p class="hint" style="margin:-4px 0 12px">${s.bot_online && s.mesin ? 'Mesin: ' + esc(s.mesin) + ' · ' : ''}Jalur stream: ${esc(jalur)}${lim.length ? ' · jatah 24 jam: ' + esc(lim.join(', ')) : ''}${s.aktif === false && !s.owner ? ' · <b>ditutup oleh Owner</b>' : ''}${s.diblokir ? ' · <b>akunmu diblokir sementara</b>' : ''}</p>`;
  if (!ok && !s.owner && s.aktif === false) ssMsg(SS_ERR.ditutup, true);
}
function ssBusyUi(b) { ['ssGo', 'ssGoStream'].forEach(i => { const e = $('#' + i); if (e) e.disabled = !!b; }); const p = $('#ssProg'); if (p) p.hidden = !b; if (!b) { const bar = $('#ssProgB'); if (bar) bar.style.width = '0'; } }
function ssProg(persen, pesan) { const bar = $('#ssProgB'), t = $('#ssProgT'); if (bar) bar.style.width = Math.max(3, Math.min(100, persen || 0)) + '%'; if (t) t.textContent = pesan || ''; }

/* ---------- kirim + pantau pekerjaan ---------- */
async function ssKirimJob(jenis, url, opsi) {
  const r = await rpc('ss_kirim', { p_token: tokenNow(), p_jenis: jenis, p_url: url, p_opsi: opsi });
  if (r.error) throw new Error(ssErr(r));
  return r.id;
}
async function ssIkuti(id, jenis, my, judul) {
  SS.job = { id, jenis }; ssLS('ss_job', JSON.stringify({ id, jenis, judul, t: Date.now() }));
  let gagalNet = 0, t0 = Date.now();
  try {
    for (;;) {
      await ssWait(Date.now() - t0 < 8000 ? 900 : 1500);
      if (my !== SS.tok || !ssBuka()) throw Object.assign(new Error('keluar'), { diam: true });
      let r;
      try { r = await rpc('ss_cek', { p_token: tokenNow(), p_id: id }); gagalNet = 0; } catch (e) { if (++gagalNet > 6) throw new Error(ssNet(e)); continue; }
      if (r.error) throw new Error(ssErr(r));
      if (r.status === 'baru') ssProg(3, r.bot_online === false ? 'Menunggu bot panel (sedang offline)…' : (r.posisi > 1 ? `Antre ke-${r.posisi}…` : 'Menunggu bot…'));
      else if (r.status === 'jalan') ssProg(r.persen, r.pesan || 'Memproses…');
      else if (r.status === 'selesai') return r;
      else if (r.status === 'gagal') throw new Error(r.pesan || 'Pekerjaan gagal.');
      else if (r.status === 'batal') throw new Error('Dibatalkan.');
    }
  } finally { if (!(SS.job && SS.job.id !== id)) { SS.job = null; } ssLS('ss_job', null); }
}
async function ssBatalkan() {
  const j = SS.job; if (!j) return; const t = $('#ssProgT'); if (t) t.textContent = 'Membatalkan…';
  try { await rpc('ss_batal', { p_token: tokenNow(), p_id: j.id }); } catch (e) { ssMsg(ssNet(e), true); }
}
function ssGagal(e) { if (e && e.diam) return; ssMsg((e && e.message) || String(e), true); }
async function ssJalankan(jenis, url, opsi, judul) {
  if (SS.busy) return null;
  SS.busy = true; const my = SS.tok; ssBusyUi(true); ssProg(3, 'Mengirim ke bot…'); ssMsg(''); ssSimpanForm();
  try {
    const id = await ssKirimJob(jenis, url, opsi);
    const h = await ssIkuti(id, jenis, my, judul);
    if (my !== SS.tok) return null;
    ssStatus(my);
    return await ssTerima(jenis, h, judul);
  } catch (e) { ssGagal(e); return null; }
  finally { if (my === SS.tok) { SS.busy = false; ssBusyUi(false); } }
}
async function ssTerima(jenis, r, judul) {
  const h = r && r.hasil; if (!h) { ssMsg('Hasil kosong.', true); return; }
  if (jenis === 'scrape') {
    SS.items = Array.isArray(h.items) ? h.items : []; SS.shown = 0; SS.filter = ''; const f = $('#ssFilter'); if (f) f.value = '';
    ssRenderList(); ssRenderApi(h.api || []);
    const mesin = h.mode === 'browser' ? 'Browser' : 'Ringan';
    ssMsg(SS.items.length ? `${SS.items.length} item dari ${h.halaman || 1} halaman · mesin ${mesin}${h.terpotong ? ' · hasil dipotong (terlalu besar), kurangi jumlah halaman' : ''}.` : (h.api && h.api.length ? 'Daftar tidak ketemu di HTML, tapi ada respons API JSON (lihat di bawah).' : `Tidak ada daftar yang terdeteksi (mesin ${mesin}). Coba mesin "Browser" atau halaman lain.`), !SS.items.length && !(h.api && h.api.length));
  } else { await ssPutarHasil(h, judul); }
}
function ssScrape() {
  const url = ssUrlIn(); if (!url) return;
  ssJalankan('scrape', url, { pages: +$('#ssPages').value, mode: $('#ssMode').value, ua: $('#ssUa').value }, '');
}
function ssStreamDari(url, judul) {
  if (!ssHttp(url)) return ssMsg('Item ini tidak punya link yang bisa dibuka.', true);
  SS.ua = $('#ssUa').value;
  ssJalankan('stream', url, { mode: $('#ssMode').value, ua: SS.ua }, judul || '');
}

/* ---------- daftar hasil ---------- */
function ssRenderList() {
  const box = $('#ssList'), tools = $('#ssTools'); if (!box) return;
  const f = SS.filter, all = SS.items.map((it, i) => ({ it, i })).filter(({ it }) => !f || (it.title + ' ' + (it.text || '')).toLowerCase().includes(f));
  if (tools) { tools.hidden = !SS.items.length; $('#ssCount').textContent = f ? `${all.length} / ${SS.items.length}` : `${SS.items.length} item`; }
  if (!SS.shown) SS.shown = 120;
  const tampil = all.slice(0, SS.shown);
  box.innerHTML = tampil.map(({ it, i }) => {
    const img = ssHttp(it.image) ? `<img src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
    const ok = ssHttp(it.link);
    const sub = it.text && it.text !== it.title ? it.text.replace(/\s*\|\s*/g, ' · ').slice(0, 140) : '';
    return `<div class="ss-item">${img}<div class="ss-ib"><div class="t">${i + 1}. ${esc(it.title || '(tanpa judul)')}</div>${sub ? `<small>${esc(sub)}</small>` : ''}
      ${ok ? `<div class="ss-act"><button type="button" class="mini" data-ss="play" data-i="${i}">▶ Stream</button><a href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">Buka link</a></div>` : ''}</div></div>`;
  }).join('') + (all.length > SS.shown ? `<button type="button" class="mini" data-ss="more" data-i="0">Tampilkan lebih banyak (${all.length - SS.shown})</button>` : '');
}
function ssRenderApi(api) {
  const box = $('#ssApi'); if (!box) return;
  box.innerHTML = api && api.length ? '<h3 class="md-h3">Respons API JSON yang ditemukan</h3>' + api.map(a => `<div class="hint" style="word-break:break-all">${esc(a.url)}</div><pre class="wa-log">${esc(a.preview)}</pre>`).join('') : '';
}
function ssCsv() {
  const c = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const csv = '﻿' + ['title,link,image,text', ...SS.items.map(r => [r.title, r.link, r.image, r.text].map(c).join(','))].join('\n');
  const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), a = document.createElement('a'); a.href = u; a.download = 'hasil-scrape.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/* ---------- streaming: izin, jalur proxy, pemutar ---------- */
let ssHlsP = null;
function ssHlsLoad() {
  if (window.Hls) return Promise.resolve(true);
  if (ssHlsP) return ssHlsP;
  const urls = ['https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.17/hls.min.js'];
  ssHlsP = (async () => {
    for (const u of urls) {
      const ok = await new Promise(res => { const s = document.createElement('script'); s.src = u; s.onload = () => res(true); s.onerror = () => { s.remove(); res(false); }; document.head.appendChild(s); });
      if (ok && window.Hls) return true;
    }
    ssHlsP = null; return false;
  })();
  return ssHlsP;
}
async function ssIzin() {
  if (SS.izin && SS.izin.exp * 1000 - Date.now() > 600000) return SS.izin;
  const r = await rpc('ss_izin_buat', { p_token: tokenNow() });
  if (r.error) throw new Error(ssErr(r));
  SS.izin = r; SS.base = null; return r;
}
async function ssPing(url) { try { const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) }); if (!r.ok) return false; const j = await r.json(); return !!(j && j.ok); } catch (e) { return false; } }
async function ssBase() {
  if (SS.base && SS.base.t > Date.now()) return SS.base;
  const z = await ssIzin(), cf = window.APP_CONFIG || {}, cand = [];
  if (z.proxy_url) { const p = String(z.proxy_url).replace(/\/+$/, ''); cand.push({ nama: 'server panel', u: p + '/proxy', ping: p + '/ping' }); }
  if (z.edge && cf.SUPABASE_URL) cand.push({ nama: 'Edge Function', u: cf.SUPABASE_URL + '/functions/v1/ss-proxy', ping: cf.SUPABASE_URL + '/functions/v1/ss-proxy?ping=1' });
  for (const c of cand) if (await ssPing(c.ping)) { SS.base = { ...c, t: Date.now() + 300000 }; return SS.base; }
  SS.base = null; return null;
}
const ssPx = (b, k, s, ua) => `${b.u}?u=${encodeURIComponent(s.url)}&r=${encodeURIComponent(s.ref || '')}&k=${encodeURIComponent(k)}${ua === 'pc' ? '&ua=pc' : ''}`;
const ssTipeNama = { hls: 'HLS (.m3u8)', mp4: 'MP4', webm: 'WebM', dash: 'DASH (.mpd)', lain: 'Video' };
const ssHostNama = u => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + x.pathname.slice(0, 28); } catch (e) { return u.slice(0, 40); } };

function ssPlStop() {
  const P = SS.pl; if (P) P.tok = (P.tok || 0) + 1;
  if (SS.hls) { try { SS.hls.destroy(); } catch (e) { /* abaikan */ } SS.hls = null; }
  const v = $('#ssVid'); if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* abaikan */ } }
  const f = $('#ssEmb'); if (f) f.src = 'about:blank';
}
async function ssPutarHasil(h, judul) {
  ssPlStop();
  const streams = (h.streams || []).filter(s => ssHttp(s.url)), embed = ssHttp(h.embedUrl) ? h.embedUrl : '';
  SS.pl = { h, streams, embed, i: -1, tok: 0, judul: judul || h.judul || 'Stream', ua: SS.ua };
  const box = $('#ssPlBox'); if (!box) return;
  box.innerHTML = `<div class="ss-pl" id="ssPl"><div class="ss-plh"><b id="ssPlT"></b><button type="button" class="mini" id="ssPlX">Tutup</button></div>
    <video id="ssVid" controls playsinline preload="metadata"></video>
    <iframe id="ssEmb" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="no-referrer" hidden></iframe>
    <div class="ss-sel"><select id="ssSrc" aria-label="Sumber"></select><select id="ssQ" aria-label="Kualitas" hidden></select></div>
    <label class="wa-chk"><input type="checkbox" id="ssVia" checked> Lewat proxy (Referer otomatis, disarankan)</label>
    <div class="row wa-row"><button type="button" class="mini" id="ssCpU">Salin link stream</button><button type="button" class="mini" id="ssCpP">Salin link proxy</button><button type="button" class="mini" id="ssEmbB" hidden>Pemutar situs sumber</button></div>
    <p class="hint" id="ssPlInfo"></p></div>`;
  $('#ssPlT').textContent = SS.pl.judul + (h.mode ? ' · mesin ' + (h.mode === 'browser' ? 'Browser' : 'Ringan') : '');
  $('#ssPlX').onclick = () => { ssPlStop(); SS.pl = null; box.innerHTML = ''; };
  const sel = $('#ssSrc');
  sel.innerHTML = streams.map((s, i) => `<option value="${i}">${i + 1}. ${esc(ssTipeNama[s.tipe] || 'Video')} · ${esc(ssHostNama(s.url))}</option>`).join('');
  sel.hidden = streams.length < 2; sel.onchange = () => ssMulai(+sel.value);
  $('#ssVia').onchange = () => { if (SS.pl && SS.pl.i >= 0) ssMulai(SS.pl.i); };
  const eb = $('#ssEmbB'); eb.hidden = !embed || !streams.length; eb.onclick = () => ssEmbed();
  $('#ssCpU').onclick = async () => { const s = SS.pl && SS.pl.streams[Math.max(0, SS.pl.i)]; if (s) { await ssSalin(s.url); ssPlInfo('Link stream asli tersalin (mungkin butuh Referer untuk dibuka di aplikasi lain).'); } };
  $('#ssCpP').onclick = async () => {
    const s = SS.pl && SS.pl.streams[Math.max(0, SS.pl.i)]; if (!s) return;
    try { const b = await ssBase(); if (!b) return ssPlInfo('Jalur proxy tidak terjangkau.', true); const z = await ssIzin(); await ssSalin(ssPx(b, z.k, s, SS.pl.ua)); ssPlInfo('Link proxy tersalin (berlaku ±6 jam, bisa dibuka di pemutar lain seperti VLC / MX Player).'); } catch (e) { ssPlInfo(e.message, true); }
  };
  $('#ssVid').addEventListener('error', () => { const P2 = SS.pl; if (P2 && P2.playing) ssSumberGagal('Video tidak bisa diputar'); });
  box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  if (streams.length) { ssMulai(0); return; }
  if (embed) { ssPlInfo('Link video langsung tidak ditemukan. Memakai pemutar dari situs sumber.'); ssEmbed(); return; }
  ssPlInfo('Tidak ditemukan link video (.m3u8 / .mp4) maupun pemutar tertanam di halaman itu. Coba mesin "Browser", atau buka halaman nonton yang sebenarnya (bukan halaman daftar).', true);
  ssMsg('');
}
function ssPlInfo(t, bad) { const e = $('#ssPlInfo'); if (e) { e.textContent = t || ''; e.className = bad ? 'err' : 'hint'; } }
function ssEmbed() {
  const P = SS.pl; if (!P || !P.embed) return; ssPlStop();
  $('#ssVid').hidden = true; const f = $('#ssEmb'); f.hidden = false; f.src = P.embed;
  ssPlInfo('Pemutar dari situs sumber (bisa muncul iklan; tidak lewat proxy kita). Pilih sumber di atas untuk kembali ke pemutar sendiri.');
}
function ssSumberGagal(alasan) {
  const P = SS.pl; if (!P) return; P.playing = false;
  if (P.i + 1 < P.streams.length) { ssPlInfo(`${alasan}, mencoba sumber ${P.i + 2}…`); const s = $('#ssSrc'); if (s) s.value = P.i + 1; ssMulai(P.i + 1); }
  else if (P.embed) { ssPlInfo(`${alasan}. Beralih ke pemutar situs sumber.`); ssEmbed(); }
  else ssPlInfo(`${alasan}. Coba pakai mesin "Browser", matikan "Lewat proxy", atau minta Owner memeriksa jalur proxy.`, true);
}
async function ssMulai(i) {
  const P = SS.pl; if (!P) return; const s = P.streams[i]; if (!s) return;
  ssPlStop(); P.tok++; const my = P.tok; P.i = i; P.playing = false;
  const v = $('#ssVid'), f = $('#ssEmb'), q = $('#ssQ'); if (!v) return;
  v.hidden = false; f.hidden = true; q.hidden = true; q.innerHTML = '';
  const via = $('#ssVia').checked; let url = s.url;
  ssPlInfo('Menyiapkan…');
  if (via) {
    let b = null, z = null;
    try { z = await ssIzin(); b = await ssBase(); } catch (e) { return ssPlInfo(e.message, true); }
    if (my !== P.tok) return;
    if (!b) { ssPlInfo('Jalur proxy tidak terjangkau (server panel / Edge Function ss-proxy). Matikan "Lewat proxy" untuk mencoba langsung, atau minta Owner mengisi alamat https proxy / deploy ss-proxy.', true); return; }
    url = ssPx(b, z.k, s, P.ua);
  }
  if (s.tipe === 'dash') return ssSumberGagal('Format DASH (.mpd) belum didukung pemutar ini');
  if (s.tipe === 'hls') {
    const ok = await ssHlsLoad(); if (my !== P.tok) return;
    if (ok && window.Hls && Hls.isSupported()) {
      const hls = new Hls({ maxBufferLength: 30, enableWorker: true, manifestLoadingMaxRetry: 2, levelLoadingMaxRetry: 2, fragLoadingMaxRetry: 3 }); SS.hls = hls; let retryNet = 0, retryMed = 0;
      hls.on(Hls.Events.MANIFEST_PARSED, (_e, d) => {
        P.playing = true; ssPlInfo(`Memutar via ${via ? (SS.base ? SS.base.nama : 'proxy') : 'koneksi langsung'}.`);
        if (d.levels && d.levels.length > 1) { q.innerHTML = '<option value="-1">Kualitas: otomatis</option>' + d.levels.map((l, n) => `<option value="${n}">${l.height ? l.height + 'p' : Math.round((l.bitrate || 0) / 1000) + ' kbps'}</option>`).join(''); q.hidden = false; q.onchange = () => { hls.currentLevel = +q.value; }; }
        v.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_e, d) => {
        if (!d.fatal || my !== P.tok) return;
        if (d.type === Hls.ErrorTypes.NETWORK_ERROR && retryNet++ < 1) { hls.startLoad(); return; }
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR && retryMed++ < 2) { hls.recoverMediaError(); return; }
        ssSumberGagal(d.type === Hls.ErrorTypes.NETWORK_ERROR ? 'Sumber menolak / tidak terjangkau' : 'Format video tidak bisa diputar');
      });
      hls.loadSource(url); hls.attachMedia(v);
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) { P.playing = true; v.src = url; v.play().catch(() => {}); ssPlInfo('Memutar (HLS bawaan perangkat).'); }
    else ssSumberGagal('hls.js gagal dimuat (cek koneksi) dan perangkat tidak mendukung HLS');
    return;
  }
  P.playing = true; v.src = url; v.play().catch(() => {}); ssPlInfo(`Memutar via ${via ? (SS.base ? SS.base.nama : 'proxy') : 'koneksi langsung'}.`);
}

/* ---------- panel Owner ---------- */
function ssOwnMsg(t, bad) { const el = $('#ssOwnMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; clearTimeout(SS.msgT); if (t) SS.msgT = setTimeout(() => { const e = $('#ssOwnMsg'); if (e) e.textContent = ''; }, 8000); }
function ssOwnInit() {
  const box = $('#ssOwn'); if (!box) return;
  box.innerHTML = '<details class="notice wa-card ss-own" id="ssOwnD"><summary><b>Pengaturan Scrape + Stream (Owner)</b></summary><div id="ssOwnBody"><p class="hint">Memuat…</p></div></details>';
  $('#ssOwnD').addEventListener('toggle', () => { if ($('#ssOwnD').open) { SS.ownTok++; ssOwnLoop(SS.ownTok, SS.tok); } else SS.ownTok++; });
}
async function ssOwnLoop(my, page) {
  const d = $('#ssOwnD'); if (my !== SS.ownTok || page !== SS.tok || !ssBuka() || !d || !d.open || !isOwner()) return;
  await ssOwnPoll(page);
  clearTimeout(SS.ownT); SS.ownT = setTimeout(() => ssOwnLoop(my, page), document.hidden ? 10000 : 3000);
}
async function ssOwnPoll(page) {
  try {
    const r = await rpc('ss_owner_info', {});
    if (page !== SS.tok) return;
    if (r && r.error) { const b = $('#ssOwnBody'); if (b && !SS.ownBuilt) b.innerHTML = '<p class="err">' + esc(SS_ERR[r.error] || r.error) + '</p>'; return; }
    SS.own = r; if (!SS.ownBuilt) ssOwnBuild(); ssOwnPaint();
  } catch (e) { if (!SS.ownBuilt) { const b = $('#ssOwnBody'); if (b) b.innerHTML = '<p class="err">' + esc(ssNet(e)) + '</p>'; } else ssOwnMsg('Koneksi terputus, mencoba lagi…', true); }
}
function ssOwnBuild() {
  SS.ownBuilt = true; const c = SS.own.cfg;
  $('#ssOwnBody').innerHTML = `
  <div id="ssOwnSt"></div><p id="ssOwnMsg" class="hint" aria-live="polite"></p>
  <div class="row wa-row"><button type="button" class="mini" id="ssOwTes">Tes browser</button><button type="button" class="mini" id="ssOwRe">Restart bot</button><button type="button" class="mini danger" id="ssOwStop">Matikan</button></div>

  <h3 class="md-h3">Sambungkan panel</h3><div id="ssOwSetup"></div>

  <h3 class="md-h3">Batas & pengaturan</h3>
  <label class="wa-chk"><input type="checkbox" id="ssOwAktif"> Scrape + Stream dibuka untuk semua akun (matikan = hanya Owner)</label>
  <div class="md-grid2">
    <label class="fld">Jatah scrape / akun / 24 jam (0 = tanpa batas)<input id="ssOwHar" type="number" min="0" max="1000" inputmode="numeric"></label>
    <label class="fld">Jatah stream / akun / 24 jam (0 = tanpa batas)<input id="ssOwHarS" type="number" min="0" max="2000" inputmode="numeric"></label>
    <label class="fld">Halaman maks per scrape<input id="ssOwHal" type="number" min="1" max="20" inputmode="numeric"></label>
    <label class="fld">Batas waktu per pekerjaan (detik)<input id="ssOwDet" type="number" min="30" max="900" inputmode="numeric"></label>
    <label class="fld">Mesin bawaan<select id="ssOwMode"><option value="auto">Otomatis</option><option value="browser">Browser</option><option value="ringan">Ringan</option></select></label>
    <label class="fld">Tampil sebagai (bawaan)<select id="ssOwUa"><option value="hp">HP (Android)</option><option value="pc">PC (desktop)</option></select></label>
  </div>
  <label class="fld">Alamat https server proxy panel (opsional)<input id="ssOwProxy" type="url" inputmode="url" autocomplete="off" placeholder="https://stream.domainmu.com"></label>
  <p class="hint" id="ssOwProxyInfo"></p>
  <label class="wa-chk"><input type="checkbox" id="ssOwEdge"> Boleh pakai Edge Function ss-proxy kalau server panel tidak ada / tidak terjangkau</label>
  <div class="row wa-row"><button type="button" class="btn" id="ssOwSave">Simpan</button></div>

  <h3 class="md-h3">Antrean terbaru</h3><div id="ssOwAnt" class="md-ant"></div>
  <h3 class="md-h3">Log bot</h3><pre class="wa-log" id="ssOwLog" tabindex="0"></pre><button type="button" class="mini" id="ssOwLogClr">Bersihkan log</button>

  <details class="md-pandu"><summary><b>Panduan pasang di panel</b></summary><ol class="wa-steps">
    <li>Jalankan <code>scrapestream-setup.sql</code> di Supabase (sekali, aman diulang).</li>
    <li>Tekan <b>Buat token bot</b> di atas, salin isi <code>.env</code>-nya.</li>
    <li>Panel: server Node.js 20. Upload folder <code>scrapestream-bot</code> (atau pakai peluncur <code>node start-semua.js</code>: bot SS ikut menyala otomatis), buat <code>.env</code> dan tempel isinya. npm install pertama kali agak lama (Chromium ikut terpasang lewat paket).</li>
    <li>Streaming: Edge Function <code>ss-proxy</code> (folder <code>supabase-functions/ss-proxy</code>) di-deploy sekali, tanpa secret (matikan "Enforce JWT Verification"). Untuk tontonan banyak, isi alamat https server panel di atas dan <code>SS_PUBLIC_URL</code> di <code>.env</code>.</li>
    <li>Detail lengkap: <code>scrapestream-bot/README.txt</code>.</li></ol></details>`;
  const fire = (aksi, ok) => async () => {
    ssOwnMsg('Mengirim perintah…');
    try { const r = await rpc('ss_owner_aksi', { p_aksi: aksi }); if (r && r.error) return ssOwnMsg(SS_ERR[r.error] || r.error, true); ssOwnMsg(ok); ssOwnPoll(SS.tok); }
    catch (e) { ssOwnMsg(ssNet(e), true); }
  };
  $('#ssOwTes').onclick = fire('tes', 'Perintah dikirim. Bot mengecek Chromium (lihat log / mesin di atas).');
  $('#ssOwRe').onclick = fire('restart', 'Bot restart. Tunggu sekitar setengah menit; di panel Pterodactyl pastikan auto-restart nyala.');
  $('#ssOwStop').onclick = async () => { if (await konfirm('Matikan bot Scrape + Stream? Nyalakan lagi lewat panel Pterodactyl.', { ya: 'Matikan' })) fire('stop', 'Bot dimatikan.')(); };
  $('#ssOwAktif').checked = !!c.aktif; $('#ssOwHar').value = c.harian; $('#ssOwHarS').value = c.harian_stream; $('#ssOwHal').value = c.maks_hal; $('#ssOwDet').value = c.maks_detik;
  $('#ssOwMode').value = c.mode; $('#ssOwUa').value = c.ua; $('#ssOwProxy').value = c.proxy_url || ''; $('#ssOwEdge').checked = !!c.pakai_edge;
  $('#ssOwSave').onclick = async () => {
    try {
      const r = await rpc('ss_owner_cfg', { p_aktif: $('#ssOwAktif').checked, p_harian: +$('#ssOwHar').value, p_harian_stream: +$('#ssOwHarS').value, p_maks_hal: +$('#ssOwHal').value, p_maks_detik: +$('#ssOwDet').value, p_mode: $('#ssOwMode').value, p_ua: $('#ssOwUa').value, p_proxy_url: $('#ssOwProxy').value, p_edge: $('#ssOwEdge').checked });
      if (r && r.error) return ssOwnMsg(SS_ERR[r.error] || r.error, true);
      SS.base = null; SS.izin = null; ssOwnMsg('Disimpan. Bot memakainya dalam beberapa detik.'); ssOwnPoll(SS.tok); ssStatus(SS.tok);
    } catch (e) { ssOwnMsg(ssNet(e), true); }
  };
  $('#ssOwLogClr').onclick = async () => { try { await rpc('ss_owner_log_hapus', {}); ssOwnPoll(SS.tok); } catch (e) { ssOwnMsg(ssNet(e), true); } };
}
function ssSpekBaris(nama, batas, pakai, satuan, extra) {
  if (!(batas > 0) || pakai == null) return `<div class="md-sp"><b>${nama}</b><small>belum ada data</small></div>`;
  const pk = Math.min(pakai, batas), sisa = Math.max(0, batas - pk), pct = Math.round(pk / batas * 100);
  const f = n => satuan === 'MB' ? (n >= 1024 ? (n / 1024).toFixed(2).replace('.', ',') + ' GB' : Math.round(n) + ' MB') : (Math.round(n * 10) / 10).toString().replace('.', ',') + '%';
  return `<div class="md-sp"><b>${nama}</b><div class="md-bar${pct >= 85 ? ' md-bar-r' : ''}"><span style="width:${Math.max(2, pct)}%"></span></div>
    <small>Awal ${f(batas)} · Terpakai ${f(pk)} (${pct}%) · Sisa ${f(sisa)}${extra ? ' · ' + extra : ''}</small></div>`;
}
function ssOwnPaint() {
  const i = SS.own; if (!i || !$('#ssOwnSt')) return;
  const hidup = i.hb_umur != null && i.hb_umur < 30;
  const st = hidup ? (i.state === 'berhenti' ? 'Dimatikan dari website' : 'Online') : (i.token_set ? 'Offline (bot panel belum menyala)' : 'Token belum dibuat');
  const sp = i.spek || {};
  const proxyTxt = i.cfg.proxy_url ? 'alamat dari Owner: ' + i.cfg.proxy_url : (i.proxy_server ? (i.proxy_url_bot ? 'server panel menyala (' + i.proxy_url_bot + ')' : 'server panel menyala, tetapi SS_PUBLIC_URL belum diisi (website belum bisa memakainya)') : 'server panel tidak menyala');
  $('#ssOwnSt').innerHTML = `<div class="wa-badge ${hidup && i.state !== 'berhenti' ? 'wa-ok' : ''}"><i></i><b>${esc(st)}</b></div>
    <div class="wa-grid"><span>Mesin</span><b>${esc(i.mesin || '-')}${i.mesin_gagal ? ' · browser gagal: ' + esc(i.mesin_gagal) : ''}</b>
    <span>Jalur proxy</span><b>${esc(proxyTxt)}${i.cfg.pakai_edge ? ' · cadangan Edge Function aktif' : ''}</b><span>Data proxy panel</span><b>${i.proxy_mb != null ? i.proxy_mb + ' MB (sejak bot start)' : '-'}</b>
    <span>Pekerjaan</span><b>${i.ok} berhasil · ${i.gagal} gagal</b><span>Bot</span><b>${esc(i.versi || '-')}</b></div>
    ${hidup ? `<div class="md-spek"><h4>Spek panel (real time)</h4>${ssSpekBaris('CPU', sp.cpu_batas, sp.cpu_pakai, '%', sp.cpu_inti ? sp.cpu_inti + ' inti di server' : '')}${ssSpekBaris('RAM', sp.ram_total, sp.ram_pakai, 'MB')}${ssSpekBaris('Disk', sp.disk_total, sp.disk_pakai, 'MB', sp.disk_sumber === 'du' ? 'dihitung dari folder panel' : '')}</div>` : '<p class="hint">Spek tampil saat bot online.</p>'}`;
  $('#ssOwProxyInfo').textContent = 'Kosong = pakai SS_PUBLIC_URL dari .env bot, lalu Edge Function. Harus https (website di https tidak boleh memuat video http).';
  const sb = $('#ssOwSetup');
  if (sb && !sb.dataset.tok) sb.innerHTML = `<p class="hint">${i.token_set ? 'Token sudah dibuat.' : 'Belum ada token.'} Membuat token baru membuat token lama tidak berlaku.</p><button type="button" class="btn" id="ssTokBtn">Buat token bot</button><pre class="wa-log" id="ssEnv" hidden></pre>`;
  const tb = $('#ssTokBtn');
  if (tb && !tb.onclick) tb.onclick = async () => {
    try {
      const r = await rpc('ss_owner_token', {}); if (r.error) return ssOwnMsg(SS_ERR[r.error] || r.error, true);
      sb.dataset.tok = '1'; const u = window.APP_CONFIG || {};
      const e = $('#ssEnv'); e.hidden = false; e.textContent = `SUPABASE_URL=${u.SUPABASE_URL}\nSUPABASE_KEY=${u.SUPABASE_ANON_KEY}\nSS_BOT_TOKEN=${r.token}\nSS_PUBLIC_URL=\nSS_PORT=`;
      ssOwnMsg('Token dibuat. Salin isi .env di bawah sekarang, hanya tampil sekali.');
    } catch (x) { ssOwnMsg(ssNet(x), true); }
  };
  $('#ssOwAnt').innerHTML = i.antri.length ? i.antri.map(a => `<div class="md-ar"><b>#${a.id} ${esc(a.jenis)}</b> <span class="rw-b ${a.status === 'selesai' ? 'c' : 'b'}">${esc(a.status)}</span> <small>${esc(a.akun)}${a.url ? ' · ' + esc(a.url) : ''}${a.pesan && a.status !== 'selesai' ? ' · ' + esc(a.pesan) : ''}</small></div>`).join('') : '<p class="hint">Belum ada pekerjaan.</p>';
  const log = $('#ssOwLog'), near = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.textContent = i.log.map(x => `${ssJam(x.waktu)} [${x.l}] ${x.t}`).join('\n') || 'Belum ada log.';
  if (near) log.scrollTop = log.scrollHeight;
}

const ssBtnEl = $('#ssBtn'); if (ssBtnEl) { ssBtnEl.hidden = !useDb; ssBtnEl.onclick = ssOpen; }
