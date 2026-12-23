/* SCRAPE JS (v32; v158: tampilan daftar & hasil dirombak; v157: editor kode dengan rapikan otomatis, cek sintaks, indent, kurung otomatis, draf). Butuh scrape-setup.sql + Edge Function scrape-fetch. Skrip tersimpan di Supabase, dijalankan di Web Worker browser dengan fetch yang diteruskan lewat scrape-fetch.
   Format skrip: ISI fungsi async; input di ctx.text (juga m.text); hasil lewat `return`. Contoh: tiktok.js (diakhiri `return JHTT();`).
   Memakai: rpc, tokenNow, isOwner, dlg, esc, $, cfg, getToken, useDb (app.js), dmLogged (dm.js), needLogin (saldo.js). */
'use strict';

const SCRAPE_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/scrape-fetch';
const SCR = { stop: null, staff: false };
const scrErr = r => ({
  sesi_habis: 'Sesi habis. Masuk lagi.', bukan_staff: 'Hanya Owner / SubOwner / Admin yang boleh menambah atau menghapus skrip.',
  nama_tidak_valid: 'Nama skrip 1-40 karakter.', kode_kosong: 'Isi kode JavaScript (pilih file .js atau tempel kodenya).',
  kode_terlalu_besar: 'Kode terlalu besar (maks 300.000 karakter).', penuh: 'Sudah ada 100 skrip. Hapus yang tidak dipakai dulu.', tidak_ada: 'Skrip tidak ditemukan.'
}[r.error] || 'Gagal. Pastikan scrape-setup.sql dan scrape-v2-setup.sql sudah dijalankan.');

/* ---------- kode yang berjalan DI DALAM Web Worker (dibungkus lewat toString) ---------- */
function scrapeWorkerMain() {
  const pend = new Map(); let seq = 0;
  class Resp {
    constructor(r) {
      this.status = r.status; this.ok = r.status >= 200 && r.status < 300; this.url = r.url; this.redirected = false; this.statusText = '';
      this._b = r.body || ''; this._h = r.headers || {}; this._c = r.setCookie || [];
      this._bin = null;   // v161: balasan biner (gambar dll) datang sebagai base64
      if (r.bodyB64) { const s = atob(r.bodyB64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); this._bin = u; }
      this.binary = !!r.binary;
      const me = this;
      this.headers = {
        get: k => { k = String(k).toLowerCase(); return k === 'set-cookie' ? (me._c.length ? me._c.join(', ') : null) : (k in me._h ? me._h[k] : null); },
        has: k => me.headers.get(k) !== null, getSetCookie: () => me._c.slice(),
        forEach: f => Object.keys(me._h).forEach(k => f(me._h[k], k)),
        entries: () => Object.entries(me._h)[Symbol.iterator](), keys: () => Object.keys(me._h)[Symbol.iterator](), values: () => Object.values(me._h)[Symbol.iterator]()
      };
    }
    async text() { return this._bin ? new TextDecoder().decode(this._bin) : this._b; }
    async json() { return JSON.parse(await this.text()); }
    async arrayBuffer() { return this._bin ? this._bin.buffer.slice(this._bin.byteOffset, this._bin.byteOffset + this._bin.byteLength) : new TextEncoder().encode(this._b).buffer; }
    async bytes() { return new Uint8Array(await this.arrayBuffer()); }
    async blob() { return new Blob([this._bin || this._b], { type: this._h['content-type'] || '' }); }
    clone() { const c = new Resp({ status: this.status, url: this.url, body: this._b, headers: this._h, setCookie: this._c, binary: this.binary }); c._bin = this._bin; return c; }
  }
  const abortErr = () => Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
  /* v161: isi permintaan boleh string / URLSearchParams / FormData (multipart) / Blob / ArrayBuffer / Uint8Array. Biner dikirim sebagai base64 (maks 8 MB). */
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  async function bodyKeBytes(body, h) {
    const enc = new TextEncoder(), hasCT = Object.keys(h).some(k => k.toLowerCase() === 'content-type');
    if (body == null) return { text: undefined };
    if (typeof body === 'string') return { text: body };
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) { if (!hasCT) h['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8'; return { text: body.toString() }; }
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      const bd = '----MochiLynForm' + Math.random().toString(16).slice(2) + Date.now().toString(16), parts = [];
      const esc = s => String(s).replace(/"/g, '%22').replace(/\r?\n/g, ' ');
      for (const [k, v] of body.entries()) {
        if (typeof v === 'string') parts.push(enc.encode('--' + bd + '\r\nContent-Disposition: form-data; name="' + esc(k) + '"\r\n\r\n' + v + '\r\n'));
        else { parts.push(enc.encode('--' + bd + '\r\nContent-Disposition: form-data; name="' + esc(k) + '"; filename="' + esc(v.name || 'blob') + '"\r\nContent-Type: ' + (v.type || 'application/octet-stream') + '\r\n\r\n')); parts.push(new Uint8Array(await v.arrayBuffer())); parts.push(enc.encode('\r\n')); }
      }
      parts.push(enc.encode('--' + bd + '--\r\n'));
      const n = parts.reduce((a, p) => a + p.length, 0), all = new Uint8Array(n); let o = 0; parts.forEach(p => { all.set(p, o); o += p.length; });
      Object.keys(h).forEach(k => { if (k.toLowerCase() === 'content-type') delete h[k]; });
      h['Content-Type'] = 'multipart/form-data; boundary=' + bd;
      return { bin: all };
    }
    if (typeof Blob !== 'undefined' && body instanceof Blob) { if (!hasCT && body.type) h['Content-Type'] = body.type; return { bin: new Uint8Array(await body.arrayBuffer()) }; }
    if (body instanceof ArrayBuffer) return { bin: new Uint8Array(body) };
    if (ArrayBuffer.isView(body)) return { bin: new Uint8Array(body.buffer, body.byteOffset, body.byteLength) };
    return { text: String(body) };
  }
  function pfetch(url, opts) {
    opts = opts || {};
    return new Promise(async (ok, no) => {
      const id = ++seq;
      if (opts.signal && opts.signal.aborted) return no(abortErr());
      let h = {};
      if (opts.headers) {
        if (Array.isArray(opts.headers)) opts.headers.forEach(p => { h[p[0]] = p[1]; });
        else if (typeof opts.headers.forEach === 'function') opts.headers.forEach((v, k) => { h[k] = v; });
        else h = Object.assign({}, opts.headers);
      }
      let bk;
      try { bk = await bodyKeBytes(opts.body, h); } catch (e) { return no(e); }
      if (bk.bin && bk.bin.length > 8 * 1024 * 1024) return no(new Error('Isi permintaan lebih dari 8 MB.'));
      pend.set(id, { ok: r => ok(new Resp(r)), no });
      if (opts.signal) opts.signal.addEventListener('abort', () => { if (pend.delete(id)) no(abortErr()); });
      postMessage({ t: 'fetch', id, url: String(url && url.url ? url.url : url), method: opts.method || 'GET', headers: h, body: bk.text, bodyB64: bk.bin ? b64(bk.bin) : undefined });
    });
  }
  onmessage = async e => {
    const d = e.data;
    if (d.t === 'fetch') { const p = pend.get(d.id); if (p) { pend.delete(d.id); if (d.err) p.no(new Error(d.err)); else p.ok(d.res); } return; }
    if (d.t !== 'run') return;
    try {
      ['XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB', 'caches', 'EventSource', 'BroadcastChannel', 'SharedWorker', 'Worker'].forEach(k => { try { self[k] = undefined; } catch (_) { /* abaikan */ } });
      self.fetch = pfetch;
      const AF = Object.getPrototypeOf(async function () {}).constructor;
      const files = (d.files || []).map(f => new File([f.buf], f.name, { type: f.type }));   // v161: file lampiran dari HP (ctx.files[0].arrayBuffer())
      const ctx = { text: d.text, args: [d.text], files, file: files[0] || null }; ctx.m = ctx;
      const out = await new AF('ctx', 'm', d.code)(ctx, ctx);
      postMessage({ t: 'done', out: out === undefined ? '(skrip tidak mengembalikan apa pun)' : (typeof out === 'string' ? out : JSON.stringify(out, null, 2)) });
    } catch (err) { postMessage({ t: 'err', err: String((err && err.message) || err) }); }
  };
}

async function scrapeFetch(d) {
  const h = { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  const r = await fetch(SCRAPE_EDGE, { method: 'POST', headers: h, body: JSON.stringify({ token: tokenNow() || '', url: d.url, method: d.method, headers: d.headers, body: d.body, bodyB64: d.bodyB64, b64: true }) });
  if (r.status === 404) throw new Error('Edge Function scrape-fetch belum dipasang (lihat README bagian X).');
  if (r.status === 401 || r.status === 403) throw new Error('Edge Function scrape-fetch menolak: matikan "Enforce JWT Verification" di pengaturan fungsinya.');
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('Balasan scrape-fetch tidak dikenal.');
  if (j.error) throw new Error('scrape-fetch: ' + j.error + (j.detail ? ' (' + j.detail + ')' : ''));
  return j;
}
function scrapeRun(code, text, files) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob(['(' + scrapeWorkerMain.toString() + ')()'], { type: 'text/javascript' }));
    let w, done = false, tm = 0;
    const fin = r => { if (done) return; done = true; clearTimeout(tm); SCR.stop = null; try { w.terminate(); } catch (e) { /* abaikan */ } URL.revokeObjectURL(url); resolve(r); };
    try { w = new Worker(url); } catch (e) { URL.revokeObjectURL(url); return resolve({ err: 'Browser tidak bisa membuat Web Worker.' }); }
    tm = setTimeout(() => fin({ err: 'Waktu habis (90 detik).' }), 90000);
    SCR.stop = () => fin({ err: 'Dihentikan.' });
    w.onerror = e => fin({ err: 'Galat di skrip: ' + (e.message || 'tidak diketahui') + '. Kalau pesannya soal eval / CSP, hosting memblokir eval di Worker.' });
    w.onmessage = async e => {
      const d = e.data;
      if (d.t === 'done') fin({ out: d.out });
      else if (d.t === 'err') fin({ err: d.err });
      else if (d.t === 'fetch') {
        try { const res = await scrapeFetch(d); if (!done) w.postMessage({ t: 'fetch', id: d.id, res }); }
        catch (er) { if (!done) w.postMessage({ t: 'fetch', id: d.id, err: er.message }); }
      }
    };
    w.postMessage({ t: 'run', code, text, files: files || [] }, (files || []).map(f => f.buf));
  });
}

/* ---------- preview hasil: video, gambar, musik dari tautan di dalam JSON ---------- */
function scrapeMedia(obj) {
  const hasil = [], lihat = new Set();
  const jalan = (v, path, d) => {
    if (d > 7 || v === null || v === undefined) return;
    if (typeof v === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(v)) {   // v161: gambar hasil skrip (mis. poster, QR) langsung berupa data URL
      if (!lihat.has(v) && v.length < 14e6) { lihat.add(v); hasil.push({ k: 'img', url: v, path }); }
      return;
    }
    if (typeof v === 'string') {
      if (!/^https?:\/\/[^\s"'<>]+$/.test(v) || lihat.has(v) || /avatar/i.test(path)) return;
      const p = path.toLowerCase(), u = v.toLowerCase().split('?')[0];
      let k = null;
      if (/\.(mp3|m4a|aac|ogg|opus|wav|flac)$/.test(u) || /(^|[._\[])(music|audio|mp3|sound)/.test(p)) k = 'audio';
      else if (/\.(jpe?g|png|webp|gif|avif|bmp)$/.test(u) || /(^|[._\[])(cover|image|images|thumb|thumbnail|poster|photo|pic)/.test(p)) k = 'img';
      else if (/\.(mp4|webm|mov|m4v|mkv|3gp)$/.test(u) || /(^|[._\[])(video|videonowm|nowm|play|hdplay|wmplay|hd|sd)/.test(p)) k = 'video';
      if (k) { lihat.add(v); hasil.push({ k, url: v, path }); }
    } else if (Array.isArray(v)) v.slice(0, 40).forEach((x, i) => jalan(x, path + '[' + i + ']', d + 1));
    else if (typeof v === 'object') Object.keys(v).slice(0, 60).forEach(key => jalan(v[key], path ? path + '.' + key : key, d + 1));
  };
  jalan(obj, '', 0);
  let judul = '';
  const cari = (v, d) => { if (judul || d > 5 || !v || typeof v !== 'object') return; for (const key of ['title', 'judul', 'caption', 'desc', 'description']) { if (typeof v[key] === 'string' && v[key].trim()) { judul = v[key].trim(); return; } } Object.keys(v).slice(0, 30).forEach(key => cari(v[key], d + 1)); };
  cari(obj, 0);
  return { judul: judul.slice(0, 200), item: hasil };
}
/* header unduhan yang disertakan skrip (mis. headersDownload di tiktok.js) */
function scrapeHdr(obj) {
  let f = null;
  const j = (v, d) => {
    if (f || d > 5 || !v || typeof v !== 'object') return;
    for (const k of Object.keys(v)) { if (/header/i.test(k) && v[k] && typeof v[k] === 'object' && !Array.isArray(v[k]) && Object.values(v[k]).every(x => typeof x === 'string')) { f = v[k]; return; } }
    Object.keys(v).slice(0, 40).forEach(k => j(v[k], d + 1));
  };
  j(obj, 0); return f || {};
}
const scrHdrFor = (url, hd) => {
  const h = Object.assign({}, hd);
  if (!Object.keys(h).some(k => /^referer$/i.test(k)) && /tiktok|tikwm/i.test(url)) h.Referer = 'https://www.tiktok.com/';
  if (!Object.keys(h).some(k => /^user-agent$/i.test(k))) h['User-Agent'] = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
  return h;
};
/* ambil file media lewat server (membawa header yang dibutuhkan situs), dengan cache per tautan */
const SCR_BLOBS = new Map();
async function scrapeBlob(url, hdr) {
  if (/^data:/i.test(url)) { const bd = await (await fetch(url)).blob(); return { blob: bd, type: bd.type || '' }; }   // v161: gambar data URL
  if (SCR_BLOBS.has(url)) return SCR_BLOBS.get(url);
  if (!hdr || !Object.keys(hdr).length) {   // tanpa header khusus: coba langsung dari browser dulu (CDN yang mengizinkan CORS), gagal -> lewat server
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
      const r0 = await fetch(url, { signal: ctl.signal }); clearTimeout(tm);
      if (r0.ok) { const b0 = await r0.blob(); if (b0.size && !/json|text\/html/i.test(b0.type)) { const v0 = { blob: b0, type: b0.type || '' }; SCR_BLOBS.set(url, v0); return v0; } }
    } catch (e0) { /* lanjut lewat server */ }
  }
  const h = { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  const r = await fetch(SCRAPE_EDGE, { method: 'POST', headers: h, body: JSON.stringify({ token: tokenNow() || '', url, method: 'GET', headers: hdr, media: true }) });
  if (r.status === 404) throw new Error('Edge Function scrape-fetch belum dipasang / belum diperbarui (README bagian Z).');
  if (r.status === 401 || r.status === 403) throw new Error('Edge Function scrape-fetch menolak (matikan Enforce JWT Verification).');
  if ((r.headers.get('content-type') || '').includes('application/json')) {
    const j = await r.json().catch(() => null);
    throw new Error(j && j.error ? ({ file_terlalu_besar: 'file lebih dari 60 MB', terlalu_sering: 'terlalu sering, coba lagi beberapa menit' }[j.error] || j.error) : 'gagal mengambil file');
  }
  const blob = await r.blob();
  if (!blob.size) throw new Error('file kosong');
  const v = { blob, type: blob.type || '' }; SCR_BLOBS.set(url, v); return v;
}
const scrNama = (k, ext) => 'MochiLyn-' + (k === 'audio' ? 'Audio' : k === 'video' ? 'Video' : 'Foto') + '-' + scrKode() + '-(DT).' + ext;   // (DT) = DongTube
const scrKode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
// nama file: MochiLyn-Audio-<kode>-(DT).mp3 / MochiLyn-Video-<kode>-(DT).mp4 / MochiLyn-Foto-<kode>-(DT).jpg|png
async function scrapeUnduh(btn, k, url, hdr) {
  const lbl = btn.textContent; btn.disabled = true; btn.textContent = 'Mengunduh…';
  try {
    const { blob, type } = await scrapeBlob(url, hdr);
    let out = blob, ext = k === 'audio' ? 'mp3' : k === 'video' ? 'mp4' : 'jpg';
    if (k === 'img') {
      if (/png/i.test(type)) ext = 'png';
      else if (/jpe?g/i.test(type)) ext = 'jpg';
      else { try { const bmp = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); out = await new Promise(ok => c.toBlob(ok, 'image/png')); ext = 'png'; } catch (e) { ext = 'jpg'; } }
    }
    // v141: Chrome menentukan ekstensi dari tipe file. Audio dari server sering bertipe video/mp4 -> tersimpan .mp4. Paksa tipe sesuai jenisnya.
    if (k === 'audio') out = new Blob([out], { type: 'audio/mpeg' }); else if (k === 'video') out = new Blob([out], { type: 'video/mp4' });
    const nama = scrNama(k, ext);
    const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = nama; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    btn.textContent = '✔ Tersimpan';
  } catch (e) { btn.textContent = lbl; kabar('Gagal mengunduh: ' + e.message); }
  btn.disabled = false; setTimeout(() => { btn.textContent = lbl; }, 2500);
}

/* ---------- v158: tampilan hasil yang rapi & lengkap ---------- */
const SCR_LABEL = { hdplay: 'HD', hd: 'HD', play: 'SD', sd: 'SD', wmplay: 'Dengan watermark', nowm: 'Tanpa watermark', videonowm: 'Tanpa watermark', video: 'Video', music: 'Musik', audio: 'Audio', mp3: 'MP3', sound: 'Suara', cover: 'Sampul', thumb: 'Thumbnail', thumbnail: 'Thumbnail', poster: 'Poster', image: 'Gambar', images: 'Gambar', photo: 'Foto', pic: 'Foto' };
const scrLabel = path => {
  const p = String(path || ''), seg = p.split('.').pop().replace(/\[\d+\]$/, ''), idx = (p.match(/\[(\d+)\]$/) || [])[1];
  return (SCR_LABEL[seg.toLowerCase()] || seg || 'Berkas') + (idx !== undefined ? ' ' + (+idx + 1) : '');
};
const scrRapiKunci = k => { const s = String(k || '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim(); return s ? s[0].toUpperCase() + s.slice(1) : 'Data'; };
/* info singkat (nama, durasi, angka, dll) dari JSON: nilai biasa saja, tanpa tautan / array / objek */
function scrapeDetail(obj, judul) {
  const out = [];
  const jalan = (v, key, d) => {
    if (out.length >= 12 || d > 3 || v === null || v === undefined || Array.isArray(v)) return;
    if (typeof v === 'object') { Object.keys(v).slice(0, 40).forEach(k => jalan(v[k], k, d + 1)); return; }
    if (typeof v === 'boolean' || /^(code|status|success|ok|msg|message|error|statuscode)$/i.test(key)) return;   // data teknis, bukan info untuk pengguna
    if (typeof v === 'string' && (!v.trim() || v.length > 140 || /^https?:\/\//i.test(v.trim()) || v.trim() === judul)) return;
    let tampil = v;
    if (typeof v === 'number') {
      if (/(time|date|tanggal|waktu|created)/i.test(key) && v > 1e9 && v < 4e12) { try { tampil = new Date(v < 1e11 ? v * 1000 : v).toLocaleString('id-ID'); } catch (e) { tampil = v; } }
      else tampil = v.toLocaleString('id-ID');
    }
    out.push([scrRapiKunci(key), String(tampil)]);
  };
  jalan(obj, '', 0); return out;
}
const scrTunggu = ms => new Promise(ok => setTimeout(ok, ms));
const scrUnduhTeks = (isi, nama, tipe) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([isi], { type: tipe })); a.download = nama; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
const scrSalin = async (teks, btn, awal) => { try { await navigator.clipboard.writeText(teks); if (btn) { btn.textContent = 'Tersalin ✓'; setTimeout(() => { btn.textContent = awal; }, 1500); } } catch (er) { prompt('Salin:', teks.slice(0, 4000)); } };

/* isi kotak hasil: kartu per jenis (video, audio, foto, info, tautan lain, data mentah). Mengembalikan jumlah media yang ditampilkan. */
function scrapeHasil(box, obj, txt) {
  box.innerHTML = '';
  const { judul, item } = scrapeMedia(obj), hd = scrapeHdr(obj);
  const mk = (tag, props, ...anak) => { const e = Object.assign(document.createElement(tag), props || {}); anak.forEach(x => x && e.append(x)); return e; };
  const kartu = (ikon, judulK, jml) => { const s = mk('section', { className: 'sc2-card' }); s.append(mk('h3', { innerHTML: `<span>${ikon}</span> ${esc(judulK)}${jml > 1 ? ` <small>(${jml})</small>` : ''}` })); box.append(s); return s; };
  const note = t => mk('p', { className: 'hint', textContent: t });
  const tombol = (k, u) => mk('div', { className: 'sc2-btns' },
    mk('a', { className: 'mini', href: u, target: '_blank', rel: 'noopener noreferrer', textContent: '↗ Buka' }),
    mk('button', { type: 'button', className: 'mini', textContent: 'Salin', onclick: e => scrSalin(u, e.currentTarget, 'Salin') }),
    mk('button', { type: 'button', className: 'mini sc-dl sc2-dl', textContent: '⬇ Unduh', onclick: e => scrapeUnduh(e.currentTarget, k, u, scrHdrFor(u, hd)) }));
  // putar langsung; kalau situs menolak (butuh header), otomatis ambil lewat server lalu putar dari file yang sudah diambil
  const putar = (u, el, mime) => {
    el.onerror = async () => {
      el.onerror = null; const h = note('Memuat lewat server…'); el.after(h);
      try { const b = await scrapeBlob(u, scrHdrFor(u, hd)); el.src = URL.createObjectURL(new Blob([b.blob], { type: mime })); el.load(); h.remove(); }
      catch (e) { h.textContent = 'Preview tidak bisa dimuat (' + e.message + '). Pakai Buka / Salin / Unduh.'; el.remove(); }
    };
    return el;
  };
  const baris = (k, x) => mk('div', { className: 'sc2-row' }, mk('small', { className: 'sc2-lbl', textContent: (k === 'video' ? '🎬 ' : '🎵 ') + scrLabel(x.path), title: x.path }), mk('code', { className: 'sc2-url', textContent: x.url.length > 64 ? x.url.slice(0, 64) + '…' : x.url }), tombol(k, x.url));

  if (judul) { const j = mk('section', { className: 'sc2-card sc2-judul' }); j.append(mk('small', { textContent: 'Judul' }), mk('p', { textContent: judul })); box.append(j); }
  const dt = scrapeDetail(obj, judul);
  if (dt.length) {
    const s = kartu('ℹ', 'Info'); const g = mk('dl', { className: 'sc2-info' });
    dt.forEach(([k, v]) => g.append(mk('dt', { textContent: k }), mk('dd', { textContent: v })));
    s.append(g);
  }
  const vids = item.filter(x => x.k === 'video'), auds = item.filter(x => x.k === 'audio'), imgs = item.filter(x => x.k === 'img').slice(0, 24);
  if (vids.length) {
    const s = kartu('🎬', 'Video', vids.length);
    vids.slice(0, 2).forEach(x => s.append(mk('div', { className: 'sc2-media' }, mk('small', { className: 'sc2-lbl', textContent: scrLabel(x.path), title: x.path }), putar(x.url, mk('video', { controls: true, playsInline: true, preload: 'metadata', src: x.url, className: 'sc-video' }), 'video/mp4'), tombol('video', x.url))));
    vids.slice(2).forEach(x => s.append(baris('video', x)));
  }
  if (auds.length) {
    const s = kartu('🎵', 'Audio', auds.length);
    auds.slice(0, 2).forEach(x => s.append(mk('div', { className: 'sc2-media' }, mk('small', { className: 'sc2-lbl', textContent: scrLabel(x.path), title: x.path }), putar(x.url, mk('audio', { controls: true, preload: 'none', src: x.url, className: 'sc-audio' }), 'audio/mpeg'), tombol('audio', x.url))));
    auds.slice(2).forEach(x => s.append(baris('audio', x)));
  }
  if (imgs.length) {
    const s = kartu('🖼', 'Foto / gambar', imgs.length); s.append(note('Ketuk gambar untuk membuka ukuran penuh.'));
    const g = mk('div', { className: 'sc-imgs' });
    imgs.forEach(x => {
      const w = mk('div', { className: 'sc-img' }), a = mk('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', title: x.path }), im = mk('img', { alt: x.path, referrerPolicy: 'no-referrer' });
      // gambar diambil lewat server dengan header yang benar (menghindari gambar hitam / diblokir); kalau gagal, coba langsung
      scrapeBlob(x.url, scrHdrFor(x.url, hd)).then(b => { const u = URL.createObjectURL(b.blob); im.src = u; a.href = u; }).catch(() => { im.src = x.url; });
      a.append(im); w.append(a, mk('small', { className: 'sc2-lbl', textContent: scrLabel(x.path) }), mk('button', { type: 'button', className: 'mini sc-dl', textContent: '⬇ Unduh', onclick: e => scrapeUnduh(e.currentTarget, 'img', x.url, scrHdrFor(x.url, hd)) }));
      g.append(w);
    });
    s.append(g);
    if (imgs.length > 1) {
      const lbl = `⬇ Unduh semua foto (${imgs.length})`;
      s.append(mk('button', { type: 'button', className: 'btn ghost sc2-all', textContent: lbl, onclick: async e => {
        const b = e.currentTarget; b.disabled = true;
        for (let i = 0; i < imgs.length; i++) { b.textContent = `Mengunduh ${i + 1}/${imgs.length}…`; await scrapeUnduh(document.createElement('button'), 'img', imgs[i].url, scrHdrFor(imgs[i].url, hd)); await scrTunggu(350); }
        b.textContent = '✔ Semua tersimpan'; b.disabled = false; setTimeout(() => { b.textContent = lbl; }, 2500);
      } }));
    }
  }
  // tautan lain yang bukan media
  const dikenal = new Set(item.map(x => x.url));
  const lain = [...new Set((txt.match(/https?:\/\/[^\s"'\\<>]+/g) || []).map(u => u.replace(/[),.;]+$/, '')))].filter(u => !dikenal.has(u)).slice(0, 20);
  if (lain.length) {
    const s = kartu('🔗', 'Tautan lain', lain.length);
    lain.forEach(u => s.append(mk('div', { className: 'sc2-row' }, mk('a', { className: 'sc2-url', href: u, target: '_blank', rel: 'noopener noreferrer', textContent: u.length > 64 ? u.slice(0, 64) + '…' : u }), mk('div', { className: 'sc2-btns sc2-btns2' }, mk('a', { className: 'mini', href: u, target: '_blank', rel: 'noopener noreferrer', textContent: '↗ Buka' }), mk('button', { type: 'button', className: 'mini', textContent: 'Salin', onclick: e => scrSalin(u, e.currentTarget, 'Salin') })))));
  }
  return item.length;
}

/* v159: tampilkan alasan asli kalau panggilan ke server gagal (dulu cuma "Gagal ... Coba lagi") */
function scrapeGalatServer(e) {
  let m = String((e && e.message) || e || ''), j = null;
  try { j = JSON.parse(m); } catch (x) { /* bukan JSON */ }
  const pesan = j ? [j.message, j.details, j.hint].filter(Boolean).join(' - ') : m, kode = j && j.code ? ' [' + j.code + ']' : '';
  let saran = '';
  if (/jwt|expired/i.test(pesan)) saran = 'Sesi login habis. Muat ulang halaman dan masuk lagi (draf kodemu tetap aman).';
  else if (/failed to fetch|networkerror|load failed|network request/i.test(pesan)) saran = 'Koneksi ke server gagal (sinyal lemah?). Coba lagi, draf kodemu tetap aman.';
  else if (/PGRST203|could not choose|not unique/i.test(pesan + kode)) saran = 'Ada fungsi ganda di database: jalankan scrape-v2-setup.sql di Supabase > SQL Editor (sekali saja).';
  else if (/PGRST202|could not find the function|schema cache/i.test(pesan + kode)) saran = 'Fungsi di database belum ada: jalankan scrape-setup.sql lalu scrape-v2-setup.sql di Supabase > SQL Editor.';
  else if (/413|too large|payload/i.test(pesan)) saran = 'Kode terlalu besar untuk dikirim.';
  return (pesan.slice(0, 300) || 'tanpa pesan') + kode + (saran ? '. ' + saran : '');
}

/* ---------- v157: alat bantu menulis kode (rapikan otomatis, cek sintaks, indent, kurung otomatis, draf) ---------- */
const SCR_FMT = { p: null };
const scrLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };
/* Prettier (±620 KB, folder lib/prettier) dimuat sekali, baru saat dipakai pertama kali */
function scrapeMuatFmt() {
  if (SCR_FMT.p) return SCR_FMT.p;
  const muat = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Gagal memuat pemformat. Cek koneksi internet.')); document.head.appendChild(s); });
  SCR_FMT.p = (async () => {
    if (!window.prettier) await muat('lib/prettier/standalone.js?v=157');
    if (!(window.prettierPlugins && window.prettierPlugins.babel)) { await muat('lib/prettier/babel.js?v=157'); await muat('lib/prettier/estree.js?v=157'); }
  })().catch(e => { SCR_FMT.p = null; throw e; });
  return SCR_FMT.p;
}
/* ubah galat Prettier jadi { msg, line, col } yang mudah dibaca */
function scrapeGalat(e) {
  const loc = e && e.loc && e.loc.start; let m = String((e && e.message) || e || '').split('\n')[0].replace(/\s*\(\d+:\d+\)\s*$/, '');
  return { msg: m, line: loc ? loc.line : 0, col: loc ? loc.column : 0 };
}
async function scrapeRapikan(kode) {
  await scrapeMuatFmt();
  return window.prettier.format(kode, { parser: 'babel', plugins: [window.prettierPlugins.babel, window.prettierPlugins.estree], tabWidth: 2, printWidth: 100, singleQuote: true });
}
/* kode dianggap "berantakan" kalau garisnya sangat panjang (mis. file minify) */
const scrapeBerantakan = k => k.length > 200 && k.length / (k.split('\n').length) > 120;
/* cek sintaks persis seperti saat dijalankan (isi fungsi async, ctx & m tersedia). Tidak menjalankan kodenya. */
async function scrapeCek(kode) {
  const AF = Object.getPrototypeOf(async function () {}).constructor;
  try { new AF('ctx', 'm', kode); return null; } catch (e) {
    let g = { msg: String(e.message || e), line: 0, col: 0 };
    try { await scrapeRapikan(kode); } catch (e2) { const g2 = scrapeGalat(e2); if (g2.line) g = g2; }
    return g;
  }
}
/* textarea jadi editor ringan: Tab/indent, Enter menjaga indentasi, kurung & kutip otomatis */
function scrapeEditor(ta, opsi) {
  const PAIR = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
  const sisip = t => {   // execCommand supaya tombol undo bawaan tetap jalan
    ta.focus();
    let ok = false; try { ok = document.execCommand('insertText', false, t); } catch (e) { ok = false; }
    if (!ok) { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  const indent = keluar => {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    const a = v.lastIndexOf('\n', s - 1) + 1;
    let b = e; if (e > s && v[e - 1] === '\n') b = e - 1;   // seleksi berakhir di awal baris: baris itu tidak ikut
    const n = v.indexOf('\n', b); b = n === -1 ? v.length : n;
    const bag = v.slice(a, b).split('\n'), baru = bag.map(l => keluar ? l.replace(/^( {1,2}|\t)/, '') : (l.length ? '  ' + l : l)).join('\n');
    ta.setSelectionRange(a, b); sisip(baru); ta.setSelectionRange(a, a + baru.length);
  };
  ta.addEventListener('keydown', e => {
    if (e.key === 'Tab' && opsi.bantu()) {
      e.preventDefault();
      if (e.shiftKey) indent(true); else if (ta.selectionStart === ta.selectionEnd) sisip('  '); else indent(false);
    }
  });
  ta.addEventListener('beforeinput', e => {
    if (!opsi.bantu()) return;
    const s = ta.selectionStart, en = ta.selectionEnd, v = ta.value;
    if (e.inputType === 'insertText' && e.data && e.data.length === 1) {
      const c = e.data;
      if (s === en && ')]}"\'`'.includes(c) && v[s] === c) { e.preventDefault(); ta.setSelectionRange(s + 1, s + 1); return; }   // ketik penutup yang sudah ada: lompati
      if (PAIR[c]) {
        const kutip = c === '"' || c === "'" || c === '`', prev = v[s - 1] || '', next = v[s] || '';
        if (s !== en) { e.preventDefault(); const isi = v.slice(s, en); sisip(c + isi + PAIR[c]); ta.setSelectionRange(s + 1, s + 1 + isi.length); return; }   // bungkus teks terpilih
        if (kutip && (/[\w$]/.test(prev) || prev === '\\')) return;   // apostrof di tengah kata / escape: biarkan
        if (next && !/[\s)\]};,.:]/.test(next)) return;
        e.preventDefault(); sisip(c + PAIR[c]); ta.setSelectionRange(s + 1, s + 1);
      }
      return;
    }
    if ((e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') && s === en) {
      e.preventDefault();
      const ls = v.lastIndexOf('\n', s - 1) + 1, ind = (v.slice(ls, s).match(/^[ \t]*/) || [''])[0];
      const a = v[s - 1], b = v[s], buka = a === '{' || a === '(' || a === '[';
      if (buka && b === ({ '{': '}', '(': ')', '[': ']' })[a]) { sisip('\n' + ind + '  ' + '\n' + ind); const p = s + 1 + ind.length + 2; ta.setSelectionRange(p, p); }
      else sisip('\n' + ind + (buka ? '  ' : ''));
    }
  });
  return { indent };
}
const SCR_DRAF = 'scr_draf';

/* ---------- tampilan ---------- */
const scrSize = n => n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';
function scrapeOpen() {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk menjalankan scraper JS.');
  dlg('scrapeDlg', `<div class="dm-top"><button type="button" class="chat-x" id="scX" aria-label="Kembali">←</button><strong id="scTitle">Scrape JS</strong><button type="button" class="mini sc-add" id="scAdd" hidden>+ Tambah JS</button></div><div class="dm-main"><div class="dm-pane" id="scMain"></div></div>`, 'dm');
  $('#scX').onclick = () => { if (SCR.view === 'list') document.getElementById('scrapeDlg').close(); else scrapeList(); };
  $('#scAdd').onclick = scrapeAddView;
  scrapeList();
}
async function scrapeList() {
  SCR.view = 'list'; if (SCR.stop) SCR.stop();
  $('#scTitle').textContent = 'Scrape JS';
  const main = $('#scMain'); main.innerHTML = '<p class="note">Memuat…</p>';
  try {
    const r = await rpc('scrape_daftar', { p_token: tokenNow() });
    if (r.error) throw new Error(r.error);
    SCR.staff = !!r.staff; $('#scAdd').hidden = !r.staff;
    const kartu = x => `<li class="sc2-item" data-run="${x.id}" data-q="${esc((x.nama + ' ' + (x.deskripsi || '') + ' ' + x.pembuat).toLowerCase())}"><span class="sc2-ic" aria-hidden="true">{ }</span><div class="sc2-tx"><b>${esc(x.nama)}</b><span class="sc2-ds">${esc(x.deskripsi || '(tanpa deskripsi)')}</span><small>${scrSize(x.ukuran)} · oleh ${esc(x.pembuat)}</small></div><div class="sc2-ac"><button type="button" class="mini sc2-go" data-run="${x.id}">▶ Jalankan</button>${r.staff ? `<button type="button" class="mini danger" data-del="${x.id}" data-n="${esc(x.nama)}">Hapus</button>` : ''}</div></li>`;
    main.innerHTML = `<p class="hint">Skrip dijalankan di browsermu (terisolasi); permintaan jaringannya diteruskan lewat server. ${r.staff ? '' : 'Menambah / menghapus skrip khusus Owner, SubOwner, Admin.'}</p>
      ${r.staff ? '<button type="button" class="mini sc2-bawaan" id="scBawaan">📦 Skrip bawaan (1 klik tambah)</button>' : ''}
      ${r.skrip.length > 4 ? '<input type="search" id="scCari" class="sc2-cari" placeholder="Cari skrip… (' + r.skrip.length + ')" autocomplete="off" aria-label="Cari skrip">' : ''}
      <ul class="sc2-list" id="scLs">${r.skrip.length ? r.skrip.map(kartu).join('') : '<li class="note">Belum ada skrip. ' + (r.staff ? 'Tekan “+ Tambah JS”.' : 'Minta Owner / Admin menambahkan.') + '</li>'}</ul><p class="note" id="scKosong" hidden>Tidak ada skrip yang cocok.</p>`;
    if ($('#scBawaan')) $('#scBawaan').onclick = () => scrapeBawaanView(r.skrip.map(x => String(x.nama).toLowerCase()));
    const cari = $('#scCari');
    if (cari) cari.oninput = () => { const q = cari.value.trim().toLowerCase(); let n = 0; main.querySelectorAll('.sc2-item').forEach(li => { const ok = !q || li.dataset.q.includes(q); li.hidden = !ok; if (ok) n++; }); $('#scKosong').hidden = n > 0; };
    main.onclick = async e => {
      const del = e.target.closest('button[data-del]');
      if (del) { if (await konfirm(`Hapus skrip "${del.dataset.n}"?`)) { try { const x = await rpc('scrape_hapus', { p_token: tokenNow(), p_id: +del.dataset.del }); if (x.error) kabar(scrErr(x)); } catch (er) { kabar('Gagal menghapus: ' + scrapeGalatServer(er)); } scrapeList(); } return; }
      const run = e.target.closest('[data-run]'); if (run) scrapeRunView(+run.dataset.run);
    };
  } catch (e) { main.innerHTML = '<p class="err">Gagal memuat. Pastikan scrape-setup.sql sudah dijalankan.</p>'; }
}
/* ---------- skrip bawaan: daftar skrip siap pakai, tambah sekali klik (khusus staff) ---------- */
function scrapeMuatBawaan() {
  if (window.SCRAPE_BAWAAN) return Promise.resolve();
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'scrape-bawaan.js?v=161'; s.onload = ok; s.onerror = () => no(new Error('Gagal memuat daftar skrip bawaan. Cek koneksi internet.')); document.head.appendChild(s); });
}
async function scrapeBawaanView(ada) {
  SCR.view = 'bawaan'; $('#scTitle').textContent = 'Skrip bawaan'; $('#scAdd').hidden = true;
  const main = $('#scMain'); main.innerHTML = '<p class="note">Memuat…</p>';
  try { await scrapeMuatBawaan(); } catch (e) { main.innerHTML = '<p class="err">' + esc(e.message) + '</p>'; return; }
  const L = window.SCRAPE_BAWAAN || [], punya = new Set(ada || []);
  const badge = p => p === 'v2' ? '<span class="sc2-tag warn" title="Butuh Edge Function scrape-fetch versi 2 (lihat README)">butuh scrape-fetch v2</span>' : p === 'v2-opsional' ? '<span class="sc2-tag" title="Mode link tanpa v2; mode lampiran file butuh v2">lampiran butuh v2</span>' : '<span class="sc2-tag ok">langsung jalan</span>';
  const kartu = (x, i) => { const sdh = punya.has(x.nama.toLowerCase()); return `<li class="sc2-item" data-b="${i}"><span class="sc2-ic" aria-hidden="true">📦</span><div class="sc2-tx"><b>${esc(x.nama)}</b><span class="sc2-ds">${esc(x.deskripsi)}</span><small>${scrSize(x.kode.length)} ${badge(x.perlu)}</small></div><div class="sc2-ac"><button type="button" class="mini" data-pasang="${i}" ${sdh ? 'disabled' : ''}>${sdh ? 'Sudah ada ✓' : '+ Tambah'}</button></div></li>`; };
  main.innerHTML = `<p class="hint">Skrip siap pakai hasil porting dari Node.js ke Scrape JS. Tekan <b>+ Tambah</b> lalu jalankan dari daftar. Yang bertanda “butuh scrape-fetch v2” baru jalan setelah Edge Function <code>scrape-fetch</code> di-deploy ulang dengan file versi terbaru.</p>
    <button type="button" class="mini" id="scSemua">Tambah semua yang belum ada</button><ul class="sc2-list">${L.map(kartu).join('')}</ul><p class="err" id="scBErr"></p>`;
  const pasang = async (i, btn) => {
    const x = L[i]; btn.disabled = true; btn.textContent = 'Menambah…';
    try {
      const r = await rpc('scrape_tambah', { p_token: tokenNow(), p_nama: x.nama, p_deskripsi: x.deskripsi, p_kode: x.kode });
      if (r.error) { btn.disabled = false; btn.textContent = '+ Tambah'; $('#scBErr').textContent = x.nama + ': ' + scrErr(r); return false; }
      punya.add(x.nama.toLowerCase()); btn.textContent = 'Sudah ada ✓'; return true;
    } catch (e) { btn.disabled = false; btn.textContent = '+ Tambah'; $('#scBErr').textContent = x.nama + ': ' + scrapeGalatServer(e); return false; }
  };
  main.onclick = async e => { const b = e.target.closest('button[data-pasang]'); if (b && !b.disabled) { $('#scBErr').textContent = ''; if (await pasang(+b.dataset.pasang, b)) kabar('Skrip ditambahkan. Jalankan dari daftar Scrape JS.'); } };
  $('#scSemua').onclick = async ev => {
    const tb = ev.currentTarget; tb.disabled = true; $('#scBErr').textContent = ''; let n = 0;
    for (const b of main.querySelectorAll('button[data-pasang]')) { if (b.disabled) continue; if (!(await pasang(+b.dataset.pasang, b))) break; n++; }
    tb.disabled = false; if (n) kabar(n + ' skrip ditambahkan.');
  };
}
/* riwayat masukan per skrip (hanya di perangkat ini) */
const scrRiw = id => { try { const a = JSON.parse(scrLS('scr_in_' + id) || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 5) : []; } catch (e) { return []; } };
const scrRiwTambah = (id, v) => { if (!v) return; const a = [v].concat(scrRiw(id).filter(x => x !== v)).slice(0, 5); scrLS('scr_in_' + id, JSON.stringify(a)); };
async function scrapeRunView(id) {
  SCR.view = 'run';
  const main = $('#scMain'); main.innerHTML = '<p class="note">Memuat…</p>';
  let s;
  try { s = await rpc('scrape_ambil', { p_token: tokenNow(), p_id: id }); if (s.error) throw new Error(s.error); } catch (e) { main.innerHTML = '<p class="err">Skrip tidak bisa dimuat.</p>'; return; }
  $('#scTitle').textContent = s.nama;
  main.onclick = null;
  main.innerHTML = `<section class="sc2-card sc2-top"><p class="sc2-desc">${esc(s.deskripsi || '(tanpa deskripsi)')}</p>
      <label class="fld">Masukan <small>(dikirim sebagai ctx.text)</small><textarea id="scIn" rows="2" maxlength="2000" placeholder="mis. link video / kata kunci (atau lampirkan file)" autocomplete="off" autocapitalize="none" spellcheck="false"></textarea></label>
      <div class="sc-tools"><button type="button" class="mini" id="scPaste">📋 Tempel</button><button type="button" class="mini" id="scClr">✕ Kosongkan</button><label class="mini sc2-file" for="scFiles">📎 Lampirkan file</label><input type="file" id="scFiles" multiple hidden></div>
      <div class="sc2-chips" id="scLamp" hidden></div>
      <div class="sc2-chips" id="scRiw" hidden></div>
      <div class="sc2-run"><button type="button" class="btn ghost" id="scStop" disabled>⏹ Stop</button><button type="button" class="btn" id="scGo">▶ Jalankan</button></div>
      <p class="sc2-st" id="scSt" role="status"></p></section>
    <div id="scHasil" class="sc2-hasil" hidden>
      <div class="sc2-head"><span class="sc2-badge" id="scBadge"></span><small id="scWkt"></small><button type="button" class="mini" id="scUlang">↻ Jalankan lagi</button></div>
      <div id="scPrev" class="sc-previews"></div>
      <div id="scErrBox" class="sc2-err" hidden></div>
      <details class="sc2-raw" id="scRawBox"><summary id="scRawSum">Data mentah</summary>
        <div class="sc-tools"><button type="button" class="mini" id="scCopy">Salin hasil</button><button type="button" class="mini" id="scDlRaw">⬇ Unduh file</button></div>
        <pre class="sc-out" id="scOut"></pre></details>
    </div>
    <details class="sc-codebox" id="scBox"><summary>Lihat kode skrip (${s.kode.split('\n').length} baris)</summary><div class="sc-tools"><button type="button" class="mini" id="scCodeSalin">Salin kode</button><button type="button" class="mini" id="scCodeFmt">✨ Rapikan tampilan</button></div><pre class="sc-code" id="scCode"></pre></details>`;
  /* kotak kode */
  const tampilKode = k => { $('#scCode').textContent = k.length > 20000 ? k.slice(0, 20000) + '\n… (dipotong, total ' + k.length.toLocaleString('id-ID') + ' karakter)' : k; };
  tampilKode(s.kode);
  let kodeRapi = false;
  const rapiTampil = async senyap => {
    if (kodeRapi) return; const b = $('#scCodeFmt'); if (b) b.disabled = true;
    try { const h = await scrapeRapikan(s.kode); if (!$('#scCode')) return; tampilKode(h); kodeRapi = true; if (b) b.textContent = '✓ Sudah rapi'; }
    catch (e) { if (!senyap) kabar('Tidak bisa dirapikan: ' + scrapeGalat(e).msg); if (b) b.disabled = false; }
  };
  $('#scCodeSalin').onclick = e => scrSalin(s.kode, e.currentTarget, 'Salin kode');
  $('#scCodeFmt').onclick = () => rapiTampil(false);
  $('#scBox').addEventListener('toggle', () => { if ($('#scBox').open && scrLS('scr_auto') !== '0' && scrapeBerantakan(s.kode)) rapiTampil(true); }, { once: true });
  /* masukan: tempel, kosongkan, riwayat */
  const inp = $('#scIn');
  const gambarRiw = () => {
    const a = scrRiw(id), box = $('#scRiw'); if (!box) return;
    box.hidden = !a.length; box.innerHTML = a.length ? '<small>Terakhir:</small>' + a.map((v, i) => `<button type="button" class="sc2-chip" data-i="${i}" title="${esc(v)}">${esc(v.length > 30 ? v.slice(0, 30) + '…' : v)}</button>`).join('') + '<button type="button" class="sc2-chip sc2-chipx" data-x="1" aria-label="Hapus riwayat">✕</button>' : '';
  };
  $('#scRiw').onclick = e => {
    const c = e.target.closest('.sc2-chip'); if (!c) return;
    if (c.dataset.x) { scrLS('scr_in_' + id, null); gambarRiw(); return; }
    inp.value = scrRiw(id)[+c.dataset.i] || ''; inp.focus();
  };
  gambarRiw();
  $('#scPaste').onclick = async () => { try { const v = await navigator.clipboard.readText(); if (v) { inp.value = v.trim().slice(0, 2000); inp.focus(); } else kabar('Papan klip kosong.'); } catch (e) { kabar('Izinkan akses papan klip, atau tempel manual di kolom.'); } };
  $('#scClr').onclick = () => { inp.value = ''; inp.focus(); };
  /* v161: lampiran file dari HP (gambar, dll) -> ctx.files di dalam skrip. Maks 4 file, 8 MB per file. */
  let lampiran = [];
  const gambarLamp = () => {
    const box = $('#scLamp'); if (!box) return;
    box.hidden = !lampiran.length;
    box.innerHTML = lampiran.map((f, i) => `<button type="button" class="sc2-chip" data-i="${i}" title="Hapus ${esc(f.name)}">📎 ${esc(f.name.length > 24 ? f.name.slice(0, 22) + '…' : f.name)} · ${scrSize(f.size)} ✕</button>`).join('');
  };
  $('#scLamp').onclick = e => { const c = e.target.closest('[data-i]'); if (!c) return; lampiran.splice(+c.dataset.i, 1); gambarLamp(); };
  $('#scFiles').onchange = e => {
    const baru = [...e.target.files]; e.target.value = '';
    for (const f of baru) {
      if (f.size > 8 * 1024 * 1024) { kabar(`"${f.name}" lebih dari 8 MB, dilewati. Untuk file besar tempel link-nya saja.`); continue; }
      if (lampiran.length >= 4) { kabar('Maksimal 4 file.'); break; }
      lampiran.push(f);
    }
    gambarLamp();
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#scGo').click(); } });
  $('#scStop').onclick = () => { if (SCR.stop) SCR.stop(); };
  $('#scUlang').onclick = () => { $('#scGo').click(); };
  /* jalan */
  $('#scGo').onclick = async () => {
    const go = $('#scGo'), st = $('#scSt'); if (go.disabled) return;
    go.disabled = true; $('#scStop').disabled = false;
    const masuk = inp.value.trim(); scrRiwTambah(id, masuk); gambarRiw();
    $('#scHasil').hidden = true; st.className = 'sc2-st run';
    const t0 = Date.now(), tick = () => { if (!$('#scSt')) return clearInterval(iv); st.textContent = '⏳ Menjalankan… ' + Math.floor((Date.now() - t0) / 1000) + ' dtk'; };
    const iv = setInterval(tick, 1000); tick();
    let berkas = [];
    try { berkas = await Promise.all(lampiran.map(async f => ({ name: f.name, type: f.type || 'application/octet-stream', buf: await f.arrayBuffer() }))); } catch (e) { berkas = []; }
    const r = await scrapeRun(s.kode, masuk, berkas);
    clearInterval(iv);
    if (!$('#scHasil')) return;
    go.disabled = false; $('#scStop').disabled = true; st.className = 'sc2-st'; st.textContent = '';
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    let txt = r.err ? r.err : r.out, parsed = null;
    if (!r.err) { try { parsed = JSON.parse(r.out); txt = JSON.stringify(parsed, null, 2); } catch (e) { /* bukan JSON, tampilkan apa adanya */ } }
    const box = $('#scHasil'), eb = $('#scErrBox'), pv = $('#scPrev'), raw = $('#scRawBox'), pre = $('#scOut');
    box.hidden = false; pv.innerHTML = ''; eb.hidden = true;
    $('#scBadge').textContent = r.err ? '✕ Gagal' : '✓ Selesai'; $('#scBadge').className = 'sc2-badge ' + (r.err ? 'err' : 'ok'); $('#scWkt').textContent = sec + ' detik';
    pre.textContent = txt.length > 40000 ? txt.slice(0, 40000) + '\n… (dipotong)' : txt;
    let jml = 0;
    if (r.err) {
      raw.hidden = true; eb.hidden = false;
      const petunjuk = /Waktu habis/i.test(r.err) ? 'Situs target lambat atau skripnya macet. Coba lagi sebentar.' : /Dihentikan/i.test(r.err) ? '' : /scrape-fetch|Edge Function/i.test(r.err) ? 'Edge Function scrape-fetch belum siap atau menolak. Cek pengaturannya di Supabase.' : /JSON|Unexpected token/i.test(r.err) ? 'Situs target membalas dengan format yang tidak terduga (mungkin diblokir atau link salah).' : 'Cek masukanmu, lalu coba lagi.';
      eb.innerHTML = `<b>${esc(r.err)}</b>${petunjuk ? '<small>' + esc(petunjuk) + '</small>' : ''}`;
    } else {
      raw.hidden = false;
      if (parsed !== null) jml = scrapeHasil(pv, parsed, txt);
      $('#scRawSum').textContent = parsed !== null ? 'Data mentah (JSON)' : 'Hasil (teks)';
      raw.open = !jml;
      if (parsed === null) { const l = [...new Set((txt.match(/https?:\/\/[^\s"'\\<>]+/g) || []).map(u => u.replace(/[),.;]+$/, '')))].slice(0, 20); if (l.length) { const c = document.createElement('section'); c.className = 'sc2-card'; c.innerHTML = '<h3><span>🔗</span> Tautan di hasil</h3>' + l.map(u => `<div class="sc2-row"><a class="sc2-url" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u.length > 64 ? u.slice(0, 64) + '…' : u)}</a><div class="sc2-btns sc2-btns2"><a class="mini" href="${esc(u)}" target="_blank" rel="noopener noreferrer">↗ Buka</a><button type="button" class="mini" data-u="${esc(u)}">Salin</button></div></div>`).join(''); c.onclick = e => { const b = e.target.closest('button[data-u]'); if (b) scrSalin(b.dataset.u, b, 'Salin'); }; pv.append(c); } }
    }
    $('#scCopy').onclick = e => scrSalin(txt, e.currentTarget, 'Salin hasil');
    $('#scDlRaw').onclick = () => scrUnduhTeks(txt, 'MochiLyn-Hasil-' + scrKode() + (parsed !== null ? '.json' : '.txt'), parsed !== null ? 'application/json' : 'text/plain');
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}
function scrapeAddView() {
  SCR.view = 'add'; $('#scTitle').textContent = 'Tambah JS';
  const main = $('#scMain');
  const optRapi = scrLS('scr_auto') !== '0', optBantu = scrLS('scr_bantu') !== '0';
  main.innerHTML = `<form id="scForm"><label class="fld">File .js (atau tempel kode di bawah)<input type="file" id="scFile" accept=".js,text/javascript,application/javascript"></label>
    <label class="fld">Nama (bebas)<input id="scNama" maxlength="40" autocomplete="off" required></label>
    <label class="fld">Deskripsi (bebas)<textarea id="scDesk" rows="2" maxlength="300"></textarea></label>
    <div class="fld"><span>Kode JavaScript (isi fungsi async, input di ctx.text, hasil lewat return)</span>
      <div class="sc-tools"><button type="button" class="mini" id="scFmt">✨ Rapikan</button><button type="button" class="mini" id="scChk">✔ Cek sintaks</button><button type="button" class="mini" id="scTabK" aria-label="Geser ke kanan (indent)">⇥</button><button type="button" class="mini" id="scTabM" aria-label="Geser ke kiri (outdent)">⇤</button><button type="button" class="mini" id="scSalin">Salin</button><button type="button" class="mini danger" id="scBersih">Kosongkan</button></div>
      <textarea id="scKode" rows="12" spellcheck="false" autocapitalize="none" autocomplete="off" autocorrect="off" wrap="off" style="font-family:monospace;font-size:.8rem;white-space:pre;overflow:auto;tab-size:2"></textarea></div>
    <label class="sc-opt"><input type="checkbox" id="scOptRapi" ${optRapi ? 'checked' : ''}> Rapikan otomatis saat pilih file / tempel kode</label>
    <label class="sc-opt"><input type="checkbox" id="scOptBantu" ${optBantu ? 'checked' : ''}> Bantu ketik (kurung & kutip otomatis, indent saat Enter)</label>
    <p class="hint" id="scSz">0 baris · 0 karakter (maks 300.000)</p><p class="hint" id="scMsg" role="status"></p><p class="err" id="scErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="scCancel">Batal</button><button class="btn" id="scSave">Simpan</button></div></form>`;
  const kode = $('#scKode'), msg = t => { $('#scMsg').textContent = t || ''; };
  const sz = () => { $('#scSz').textContent = kode.value.split('\n').length.toLocaleString('id-ID') + ' baris · ' + kode.value.length.toLocaleString('id-ID') + ' karakter (maks 300.000)'; };
  /* draf: kode / nama / deskripsi tersimpan otomatis di perangkat ini, supaya tidak hilang kalau dialog tertutup */
  let tmDraf = 0;
  const simpanDraf = () => { clearTimeout(tmDraf); tmDraf = setTimeout(() => { const d = { n: $('#scNama') ? $('#scNama').value : '', d: $('#scDesk') ? $('#scDesk').value : '', k: kode.value }; scrLS(SCR_DRAF, d.n || d.d || d.k ? JSON.stringify(d) : null); }, 500); };
  const ed = scrapeEditor(kode, { bantu: () => $('#scOptBantu').checked });
  const naikKeBaris = (line, col) => {
    const ls = kode.value.split('\n'); let off = 0; for (let i = 0; i < Math.min(line - 1, ls.length); i++) off += ls[i].length + 1;
    off += Math.min(Math.max(col - 1, 0), (ls[line - 1] || '').length);
    kode.focus(); kode.setSelectionRange(off, off); kode.scrollTop = Math.max(0, (line - 3) * (parseFloat(getComputedStyle(kode).lineHeight) || 16));
  };
  const rapikan = async (senyap) => {
    if (!kode.value.trim()) return msg('Kode masih kosong.');
    msg('Merapikan…'); $('#scFmt').disabled = true;
    try {
      const hasil = await scrapeRapikan(kode.value);
      if (hasil !== kode.value) { kode.focus(); kode.setSelectionRange(0, kode.value.length); document.execCommand('insertText', false, hasil); if (kode.value !== hasil) { kode.value = hasil; } }
      sz(); simpanDraf(); msg('✓ Kode dirapikan.');
    } catch (e) {
      const g = scrapeGalat(e);
      if (e && e.loc) { msg('Tidak bisa dirapikan, ada kesalahan sintaks' + (g.line ? ` di baris ${g.line}, kolom ${g.col}` : '') + ': ' + g.msg + '. Kode tidak diubah.'); if (g.line && !senyap) naikKeBaris(g.line, g.col); }
      else msg('Gagal merapikan: ' + g.msg);
    }
    $('#scFmt').disabled = false;
  };
  kode.addEventListener('input', () => { sz(); simpanDraf(); });
  kode.addEventListener('paste', () => {
    const kosong = !kode.value || (kode.selectionStart === 0 && kode.selectionEnd === kode.value.length);
    setTimeout(() => { if (kosong && $('#scOptRapi') && $('#scOptRapi').checked && kode.value.length >= 80) rapikan(true); }, 40);
  });
  $('#scNama').addEventListener('input', simpanDraf); $('#scDesk').addEventListener('input', simpanDraf);
  $('#scOptRapi').onchange = e => scrLS('scr_auto', e.target.checked ? null : '0');
  $('#scOptBantu').onchange = e => scrLS('scr_bantu', e.target.checked ? null : '0');
  $('#scFmt').onclick = () => rapikan(false);
  $('#scChk').onclick = async () => {
    if (!kode.value.trim()) return msg('Kode masih kosong.');
    msg('Memeriksa…');
    const g = await scrapeCek(kode.value);
    if (!g) return msg('✓ Sintaks aman. Siap disimpan dan dijalankan.');
    msg('✗ Kesalahan sintaks' + (g.line ? ` di baris ${g.line}, kolom ${g.col}` : '') + ': ' + g.msg); if (g.line) naikKeBaris(g.line, g.col);
  };
  $('#scTabK').onclick = () => ed.indent(false); $('#scTabM').onclick = () => ed.indent(true);
  $('#scSalin').onclick = async e => { try { await navigator.clipboard.writeText(kode.value); e.target.textContent = 'Tersalin!'; setTimeout(() => { e.target.textContent = 'Salin'; }, 1500); } catch (er) { prompt('Salin kode:', kode.value.slice(0, 4000)); } };
  $('#scBersih').onclick = async () => { if (kode.value && !(await konfirm('Kosongkan semua kode di kolom ini?'))) return; kode.value = ''; sz(); simpanDraf(); msg(''); };
  $('#scCancel').onclick = () => { clearTimeout(tmDraf); scrLS(SCR_DRAF, null); scrapeList(); };
  $('#scFile').onchange = () => {
    const f = $('#scFile').files[0]; if (!f) return;
    if (f.size > 320000) { $('#scErr').textContent = 'File terlalu besar (maks 300.000 karakter).'; return; }
    const fr = new FileReader();
    fr.onload = () => {
      kode.value = String(fr.result); sz(); if (!$('#scNama').value) $('#scNama').value = f.name.replace(/\.js$/i, '').slice(0, 40); simpanDraf();
      if ($('#scOptRapi').checked) rapikan(true);
    };
    fr.readAsText(f);
  };
  // pulihkan draf terakhir (kalau ada)
  try { const d = JSON.parse(scrLS(SCR_DRAF) || 'null'); if (d && (d.n || d.d || d.k)) { $('#scNama').value = d.n || ''; $('#scDesk').value = d.d || ''; kode.value = d.k || ''; sz(); msg('Draf sebelumnya dipulihkan. Tekan Batal untuk membuangnya.'); } } catch (e) { /* abaikan */ }
  sz();
  $('#scForm').onsubmit = async e => {
    e.preventDefault(); $('#scErr').textContent = ''; $('#scSave').disabled = true;
    try {
      const r = await rpc('scrape_tambah', { p_token: tokenNow(), p_nama: $('#scNama').value, p_deskripsi: $('#scDesk').value, p_kode: kode.value });
      if (r.error) { $('#scErr').textContent = scrErr(r); $('#scSave').disabled = false; return; }
      clearTimeout(tmDraf); scrLS(SCR_DRAF, null); scrapeList();
    } catch (x) { $('#scErr').textContent = 'Gagal menyimpan: ' + scrapeGalatServer(x); $('#scSave').disabled = false; }
  };
}
const scrapeBtn = $('#jsBtn'); if (scrapeBtn) { scrapeBtn.hidden = !useDb; scrapeBtn.onclick = scrapeOpen; }
