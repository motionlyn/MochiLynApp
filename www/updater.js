/* UPDATE WEBSITE LANGSUNG (v97). Butuh site-update-setup.sql + sw.js.
   - Menu titik 3 (⋮) khusus owner di header: "Upload website.zip", "Riwayat versi".
   - Zip dibuka di browser, tiap file diunggah ke Supabase Storage (bucket "site"), lalu versi baru diaktifkan.
   - File ini TIDAK ditimpa oleh zip (dilindungi di sw.js), jadi menu owner selalu ada. */
(() => {
  'use strict';
  const cfg = window.APP_CONFIG || {};
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const owner = () => { try { return typeof isOwner === 'function' && isOwner(); } catch (e) { return false; } };

  /* ---------- Pengunjung: kalau ada versi baru tapi halaman ini masih versi bawaan, muat ulang sekali ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const check = () => {
      const sw = navigator.serviceWorker.controller; if (!sw) return;
      const ch = new MessageChannel();
      ch.port1.onmessage = e => {
        const d = e.data || {};
        if (d.bypass || d.id == null || window.__SITE_OV === d.id) return;
        let g = ''; try { g = sessionStorage.getItem('siteOvTry') || ''; } catch (x) {}
        if (g === String(d.id)) return;
        try { sessionStorage.setItem('siteOvTry', String(d.id)); } catch (x) {}
        location.reload();
      };
      sw.postMessage({ type: 'check' }, [ch.port2]);
    };
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(check, 300));
    navigator.serviceWorker.ready.then(() => setTimeout(check, 600)).catch(() => {});
  }

  /* ---------- Gaya ---------- */
  const st = document.createElement('style');
  st.textContent = `
.upd-menu{position:fixed;z-index:9999;width:max-content;max-width:calc(100vw - 16px);background:var(--card);color:var(--ink);border:2px solid var(--ink);border-radius:10px;box-shadow:3px 3px 0 var(--ink);padding:6px;display:grid;gap:2px}
.upd-menu button{display:block;width:100%;text-align:left;white-space:nowrap;padding:11px 14px;border:0;border-radius:6px;background:transparent;color:var(--ink);font:inherit;font-weight:700;cursor:pointer}
.upd-menu button:hover,.upd-menu button:focus-visible{background:var(--bg)}
#updMore{font-size:1.35rem;font-weight:800;line-height:1;margin-right:auto}
body.upd-has .top .brand{margin-right:0}
#updDlg h3{margin:18px 0 8px;font-size:1.05rem}
.upd-info{margin:0 0 12px;color:var(--muted);font-weight:600}
.upd-bar{height:10px;border:2px solid var(--ink);border-radius:99px;overflow:hidden;margin:8px 0;background:var(--bg)}
.upd-bar i{display:block;height:100%;width:0;background:var(--focus);transition:width .2s}
.upd-msg{min-height:1.2em;margin:6px 0;font-weight:700}
.upd-msg.err{color:var(--danger)}
.upd-h{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--line)}
.upd-h div{flex:1;min-width:0;font-size:.9rem;overflow-wrap:anywhere}
.upd-h small{display:block;color:var(--muted)}
.upd-clean{margin-top:14px;padding:12px;border:2px solid var(--ink);border-radius:10px;background:var(--bg)}
.upd-clean h4{margin:0 0 6px;font-size:1rem}
.upd-clean .upd-info{margin-bottom:8px;font-size:.85rem}
.upd-clean .upd-r{display:flex;gap:8px;align-items:end;flex-wrap:wrap}
.upd-clean .upd-r label{flex:1;min-width:140px;margin:0;font-weight:700;font-size:.85rem}
.upd-clean select{width:100%;margin-top:4px}
.upd-chk{display:flex;gap:8px;align-items:center;margin-top:10px;font-weight:700;font-size:.88rem;cursor:pointer}
.upd-chk input{width:18px;height:18px;margin:0;accent-color:var(--focus)}
.upd-h .mini.danger{flex:none}
.upd-mode{display:grid;gap:8px;margin-bottom:12px}
.upd-mode label{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;align-items:center;padding:10px 12px;border:2px solid var(--ink);border-radius:8px;cursor:pointer;font-weight:700}
.upd-mode input{accent-color:var(--focus);width:18px;height:18px;margin:0}
.upd-mode small{grid-column:2;color:var(--muted);font-weight:600}
.upd-mode label:has(input:checked){background:var(--bg);box-shadow:inset 0 0 0 2px var(--focus)}
.upd-on{background:var(--tag);color:var(--tag-ink);font-size:.72rem;font-weight:800;padding:2px 10px;border-radius:99px}
`;
  document.head.appendChild(st);

  /* ---------- Tombol ⋮ + menu ---------- */
  let moreBtn = null, menu = null;
  const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
  function openMenu() {
    if (menu) { closeMenu(); return; }
    menu = document.createElement('div'); menu.className = 'upd-menu'; menu.setAttribute('role', 'menu');
    menu.innerHTML = '<button type="button" role="menuitem" data-a="up">⬆ Update (tambahkan)</button><button type="button" role="menuitem" data-a="rep">♻ Ganti semua</button><button type="button" role="menuitem" data-a="hist">🕘 Riwayat versi</button>';
    document.body.appendChild(menu);
    const r = moreBtn.getBoundingClientRect();
    const w = menu.offsetWidth;
    menu.style.top = (r.bottom + 6) + 'px';
    menu.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    menu.onclick = e => { const a = e.target.closest('button'); if (!a) return; closeMenu(); openDlg(a.dataset.a !== 'hist', a.dataset.a === 'rep' ? 'ganti' : a.dataset.a === 'up' ? 'update' : null); };
  }
  document.addEventListener('click', e => { if (menu && !menu.contains(e.target) && e.target !== moreBtn) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

  function sync() {
    const on = owner();
    if (on && !moreBtn) {
      const ref = $('.top .brand') || $('#ownerBtn'); if (!ref || !ref.parentNode) return;
      moreBtn = document.createElement('button'); moreBtn.type = 'button'; moreBtn.id = 'updMore'; moreBtn.className = 'dm-btn';
      moreBtn.setAttribute('aria-label', 'Menu owner'); moreBtn.setAttribute('aria-haspopup', 'menu'); moreBtn.title = 'Menu owner'; moreBtn.textContent = '⋮';
      moreBtn.onclick = openMenu;
      ref.after(moreBtn); document.body.classList.add('upd-has');
    } else if (!on && moreBtn) { closeMenu(); moreBtn.remove(); moreBtn = null; document.body.classList.remove('upd-has'); }
  }
  setInterval(sync, 800); sync();

  /* ---------- Supabase helper ---------- */
  async function sb(path, o = {}) {
    const t = await getToken();
    if (!t) throw new Error('Sesi owner habis. Login owner lagi.');
    const r = await fetch(cfg.SUPABASE_URL + path, { method: o.method || 'GET', headers: Object.assign({ apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + t }, o.headers || {}), body: o.body });
    const txt = await r.text();
    if (!r.ok) {
      if (/PGRST20[45]|does not exist|Could not find the table|relation/i.test(txt) || r.status === 404) throw new Error('Tabel belum ada. Jalankan site-update-setup.sql di Supabase > SQL Editor dulu.');
      if (r.status === 401 || r.status === 403 || /row-level security|policy/i.test(txt)) throw new Error('Ditolak server: hanya akun owner yang boleh update website.');
      throw new Error(txt.slice(0, 200) || ('Error ' + r.status));
    }
    return txt ? JSON.parse(txt) : null;
  }
  async function putBlob(h, data) {
    const t = await getToken();
    if (!t) throw new Error('Sesi owner habis. Login owner lagi.');
    const r = await fetch(cfg.SUPABASE_URL + '/storage/v1/object/site/blobs/' + h, {
      method: 'POST', body: data,
      headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/octet-stream', 'x-upsert': 'true', 'cache-control': 'max-age=31536000' }
    });
    if (!r.ok) {
      const txt = await r.text();
      if (/bucket not found/i.test(txt)) throw new Error('Bucket "site" belum ada. Jalankan site-update-setup.sql dulu.');
      if (r.status === 401 || r.status === 403 || /row-level security|policy/i.test(txt)) throw new Error('Ditolak server: hanya akun owner yang boleh upload.');
      throw new Error('Upload gagal: ' + txt.slice(0, 160));
    }
  }

  /* ---------- Baca zip di browser (tanpa library) ---------- */
  async function readZip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let e = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('File ini bukan zip yang valid.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    const td = new TextDecoder(), out = [];
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Zip rusak (daftar file tidak terbaca).');
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/');
      p += 46 + nl + xl + cl;
      if (!name.endsWith('/')) out.push({ name, method, csize, lho });
    }
    return out;
  }
  async function readEntry(buf, en) {
    const dv = new DataView(buf);
    const nl = dv.getUint16(en.lho + 26, true), xl = dv.getUint16(en.lho + 28, true);
    const s = en.lho + 30 + nl + xl;
    const data = new Uint8Array(buf, s, en.csize);
    if (en.method === 0) return data.slice();
    if (en.method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('Browser ini belum bisa membuka zip. Pakai Chrome versi terbaru.');
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    throw new Error('Metode kompresi zip tidak didukung (' + en.name + '). Buat zip biasa (Deflate).');
  }
  const hex = ab => Array.from(new Uint8Array(ab), b => b.toString(16).padStart(2, '0')).join('');
  const MIME = { html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', txt: 'text/plain', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', wasm: 'application/wasm', xml: 'application/xml', csv: 'text/csv', md: 'text/markdown' };
  const SKIP_DIR = new Set(['mc-bot', 'wa-bot', 'tele-bot', 'tiktok-bot', 'mochidown-bot', 'scrapestream-bot', 'kuroko-bot', 'supabase-functions', 'reels-storage', 'node_modules', '.git', '__macosx']);
  const PROTECTED = new Set(['sw.js', 'updater.js']);
  const wanted = rel => {
    const parts = rel.split('/'), base = parts[parts.length - 1].toLowerCase();
    if (!base || base === '.ds_store' || base === 'thumbs.db') return false;
    if (parts.slice(0, -1).some(d => SKIP_DIR.has(d.toLowerCase()) || d.startsWith('.'))) return false;
    if (base.endsWith('.sql') || base.startsWith('readme') || base.startsWith('.env')) return false;
    if (parts.length === 1 && PROTECTED.has(base)) return false;
    return true;
  };

  /* ---------- Dialog ---------- */
  let dlg = null, busy = false;
  const msg = (t, err) => { const m = $('#updMsg'); m.textContent = t || ''; m.className = 'upd-msg' + (err ? ' err' : ''); };
  const bar = f => { const b = $('#updBar'); b.hidden = f == null; if (f != null) b.firstElementChild.style.width = Math.round(f * 100) + '%'; };
  function build() {
    dlg = document.createElement('dialog'); dlg.id = 'updDlg'; dlg.className = 'wide';
    dlg.innerHTML = `<h2>Update Website</h2>
      <p class="upd-info" id="updInfo">Memuat…</p>
      <div class="upd-mode" role="radiogroup" aria-label="Mode">
        <label><input type="radio" name="updMode" value="update" checked><b>Update</b><small>Tambahkan / timpa file dari zip. File lain di situs tetap ada.</small></label>
        <label><input type="radio" name="updMode" value="ganti"><b>Ganti</b><small>Ganti semua. File yang tidak ada di zip dihapus dari situs.</small></label>
      </div>
      <label class="fld">Pilih website.zip<input type="file" id="updFile" accept=".zip,application/zip,application/x-zip-compressed"></label>
      <div class="upd-bar" id="updBar" hidden><i></i></div>
      <p class="upd-msg" id="updMsg" role="status"></p>
      <div class="row"><button type="button" class="btn ghost" id="updClose">Tutup</button><button type="button" class="btn" id="updGo">Upload &amp; pasang</button></div>
      <h3>Riwayat versi</h3>
      <div id="updHist"></div>
      <div class="upd-clean"><h4>Hemat penyimpanan Supabase</h4>
        <p class="upd-info" id="updStore">Menghitung penyimpanan…</p>
        <div class="upd-r"><label>Simpan versi terbaru<select id="updKeep"><option value="1">1 (hanya yang terbaru)</option><option value="2">2</option><option value="3">3</option><option value="5">5</option><option value="10">10</option></select></label><button type="button" class="btn ghost" id="updPrune">Hapus versi lama sekarang</button></div>
        <label class="upd-chk"><input type="checkbox" id="updAuto"> Otomatis hapus versi lama setelah tiap upload</label>
        <p class="upd-info" style="margin:8px 0 0;font-size:.8rem">Versi aktif selalu disimpan. File yang tidak dipakai versi mana pun ikut dihapus dari Storage, jadi ruang Supabase benar-benar kembali.</p></div>
      <p class="upd-info" style="margin-top:12px;font-size:.85rem">Pengunjung otomatis melihat versi baru saat membuka / memuat ulang situs. Kalau situs rusak karena zip salah, buka <b>alamat-situs/?base=1</b>, login owner, lalu pilih versi lama atau "Versi bawaan hosting".</p>`;
    document.body.appendChild(dlg);
    $('#updClose').onclick = () => { if (!busy) dlg.close(); };
    dlg.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
    $('#updGo').onclick = publish;
    $('#updKeep').value = lsGet(KEEP_KEY, '3'); if (!$('#updKeep').value) $('#updKeep').value = '3';
    $('#updAuto').checked = lsGet(AUTO_KEY, '1') === '1';
    $('#updKeep').onchange = () => lsSet(KEEP_KEY, $('#updKeep').value);
    $('#updAuto').onchange = () => lsSet(AUTO_KEY, $('#updAuto').checked ? '1' : '0');
    $('#updPrune').onclick = async () => {
      if (busy) return; const n = +$('#updKeep').value || 3;
      if (!(await (window.konfirm || (m => confirm(m)))('Hapus semua versi lama? Yang disimpan: versi aktif + ' + n + ' versi terbaru. Versi yang dihapus tidak bisa dipakai lagi.'))) return;
      busy = true; $('#updPrune').disabled = true; msg('Menghapus versi lama…');
      try { const r = await prune(n); msg(hasilTxt(r)); } catch (e) { msg(e.message, true); }
      busy = false; $('#updPrune').disabled = false; loadHist();
    };
  }
  async function openDlg(pick, mode) {
    if (!owner()) return;
    if (!dlg) build();
    msg(''); bar(null);
    if (mode) { const r = dlg.querySelector('input[name=updMode][value=' + mode + ']'); if (r) r.checked = true; }
    if (!dlg.open) dlg.showModal();
    loadHist();
    if (pick) setTimeout(() => $('#updFile').click(), 50);
  }
  /* ---------- Hapus versi lama + file yatim di Storage (v130) ---------- */
  const KEEP_KEY = 'upd_keep', AUTO_KEY = 'upd_auto';
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } };
  const fmtMB = b => (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + ' MB';
  async function stor(path, method, obj) {
    const t = await getToken(); if (!t) throw new Error('Sesi owner habis. Login owner lagi.');
    const r = await fetch(cfg.SUPABASE_URL + path, { method, headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: obj ? JSON.stringify(obj) : undefined });
    const txt = await r.text();
    if (!r.ok) {
      if (r.status === 401 || r.status === 403 || /row-level security|policy/i.test(txt)) throw new Error('Ditolak server: hanya akun owner yang boleh menghapus. Jalankan ulang site-update-setup.sql.');
      throw new Error('Storage: ' + txt.slice(0, 160));
    }
    try { return txt ? JSON.parse(txt) : null; } catch (e) { return null; }
  }
  async function listBlobs() {
    const out = [];
    for (let off = 0; ; off += 1000) {
      const j = await stor('/storage/v1/object/list/site', 'POST', { prefix: 'blobs', limit: 1000, offset: off, sortBy: { column: 'name', order: 'asc' } });
      if (!Array.isArray(j)) break;
      out.push(...j.filter(o => o && o.id));          // folder tidak punya id
      if (j.length < 1000) break;
    }
    return out;
  }
  /* keepN: simpan N versi terbaru (+ versi aktif). only: [id] = hapus hanya versi ini (kecuali yang aktif). Lalu hapus file yang tidak dipakai versi mana pun. */
  async function prune(keepN, only) {
    const [state, vs] = await Promise.all([sb('/rest/v1/site_state?id=eq.1&select=active_version'), sb('/rest/v1/site_versions?select=id&order=id.desc')]);
    const act = state && state[0] ? state[0].active_version : null;
    const ids = vs.map(v => v.id);
    let del;
    if (only) del = ids.filter(i => only.includes(i) && i !== act);
    else { const keep = new Set(ids.slice(0, Math.max(1, keepN))); if (act != null) keep.add(act); del = ids.filter(i => !keep.has(i)); }
    const kept = ids.filter(i => !del.includes(i));
    const refs = new Set();
    if (kept.length) {
      const ms = await sb('/rest/v1/site_versions?select=id,manifest&id=in.(' + kept.join(',') + ')');
      if (!ms || ms.length !== kept.length) throw new Error('Daftar versi tidak lengkap, penghapusan dibatalkan demi keamanan.');
      ms.forEach(v => Object.values(v.manifest || {}).forEach(x => { if (x && x.h) refs.add(x.h); }));
    }
    if (del.length) {
      const gone = await sb('/rest/v1/site_versions?id=in.(' + del.join(',') + ')&select=id', { method: 'DELETE', headers: { Prefer: 'return=representation' } });
      if (!Array.isArray(gone) || gone.length < del.length) throw new Error(`Server menolak hapus riwayat (terhapus ${Array.isArray(gone) ? gone.length : 0} dari ${del.length}). Jalankan site-hapus-setup.sql di Supabase > SQL Editor, lalu coba lagi.`);
    }
    const objs = await listBlobs();
    const yatim = objs.filter(o => !refs.has(o.name));
    let bytes = 0, hapus = 0;
    for (let i = 0; i < yatim.length; i += 100) {
      const part = yatim.slice(i, i + 100);
      const r = await stor('/storage/v1/object/site', 'DELETE', { prefixes: part.map(o => 'blobs/' + o.name) });
      const ok = new Set(Array.isArray(r) ? r.map(x => x && x.name) : []);
      const sudah = part.filter(o => ok.has('blobs/' + o.name));
      if (!sudah.length) throw new Error('Riwayat terhapus, tapi file di Storage ditolak server (0 terhapus). Jalankan site-hapus-setup.sql di Supabase > SQL Editor, lalu klik "Hapus semua versi lama" lagi.');
      sudah.forEach(o => { bytes += (o.metadata && +o.metadata.size) || 0; }); hapus += sudah.length;
    }
    return { versi: del.length, file: hapus, bytes };
  }
  const hasilTxt = r => r.versi || r.file ? `Selesai: ${r.versi} versi dihapus, ${r.file} file tidak terpakai dihapus (${fmtMB(r.bytes)} kembali).` : 'Tidak ada yang perlu dihapus.';
  async function paintStore() {
    const el = $('#updStore'); if (!el) return;
    try { const o = await listBlobs(); const b = o.reduce((a, x) => a + ((x.metadata && +x.metadata.size) || 0), 0); el.textContent = `Storage situs terpakai: ${fmtMB(b)} dalam ${o.length} file. (Gratis Supabase: 1 GB untuk seluruh project.)`; }
    catch (e) { el.textContent = ''; }
  }

  async function loadHist() {
    const box = $('#updHist'), info = $('#updInfo'); paintStore();
    try {
      const [state, vs] = await Promise.all([
        sb('/rest/v1/site_state?id=eq.1&select=active_version'),
        sb('/rest/v1/site_versions?select=id,created_at,label,file_count,total_bytes&order=id.desc&limit=30')
      ]);
      const act = state && state[0] ? state[0].active_version : null;
      const cur = vs.find(v => v.id === act);
      info.textContent = cur ? 'Versi aktif: ' + cur.label : 'Versi aktif: bawaan hosting (belum ada update lewat menu).';
      box.innerHTML = vs.map(v => `<div class="upd-h"><div><b>${esc(v.label || 'Versi ' + v.id)}</b><small>${new Date(v.created_at).toLocaleString('id-ID')} · ${v.file_count} file · ${(v.total_bytes / 1048576).toFixed(1)} MB</small></div>${v.id === act ? '<span class="upd-on">Aktif</span>' : `<button type="button" class="mini" data-v="${v.id}">Pakai</button><button type="button" class="mini danger" data-d="${v.id}" aria-label="Hapus versi ini" title="Hapus versi ini">🗑</button>`}</div>`).join('')
        + `<div class="upd-h"><div><b>Versi bawaan hosting</b><small>File yang ada di hosting (tanpa update)</small></div>${act == null ? '<span class="upd-on">Aktif</span>' : '<button type="button" class="mini" data-v="0">Pakai</button>'}</div>`;
      box.onclick = async e => {
        const d = e.target.closest('button[data-d]');
        if (d) {
          if (busy || !(await (window.konfirm || (m => confirm(m)))('Hapus versi ini? File yang hanya dipakai versi ini ikut dihapus dari Storage. Tidak bisa dibatalkan.'))) return;
          busy = true; d.disabled = true; msg('Menghapus versi…');
          try { msg(hasilTxt(await prune(0, [+d.dataset.d]))); } catch (er) { msg(er.message, true); }
          busy = false; loadHist(); return;
        }
        const b = e.target.closest('button[data-v]'); if (b) activate(+b.dataset.v || null, b);
      };
    } catch (e) { info.textContent = ''; box.innerHTML = ''; msg(e.message, true); }
  }
  async function activate(id, btn) {
    if (busy) return; busy = true; btn.disabled = true; msg('Mengaktifkan…');
    try {
      await sb('/rest/v1/site_state?id=eq.1', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active_version: id, updated_at: new Date().toISOString() }) });
      msg('Berhasil. Memuat ulang…'); setTimeout(() => location.reload(), 600);
    } catch (e) { busy = false; btn.disabled = false; msg(e.message, true); }
  }

  async function publish() {
    if (busy) return;
    const f = $('#updFile').files[0];
    if (!f) { msg('Pilih file .zip dulu.', true); return; }
    const ganti = (dlg.querySelector('input[name=updMode]:checked') || {}).value === 'ganti';
    if (ganti && !(await (window.konfirm || (m => confirm(m)))('GANTI SEMUA?\n\nSemua file situs diganti isi zip ini. File yang tidak ada di zip akan hilang dari situs (versi lama tetap bisa dipakai lagi lewat Riwayat versi).'))) return;
    busy = true; $('#updGo').disabled = true; msg('Membaca zip…'); bar(0);
    try {
      if (!(window.crypto && crypto.subtle)) throw new Error('Butuh koneksi HTTPS.');
      const buf = await f.arrayBuffer();
      const all = (await readZip(buf)).filter(e => !/^__macosx\//i.test(e.name));
      const idx = all.filter(e => e.name.split('/').pop().toLowerCase() === 'index.html').sort((a, b) => a.name.split('/').length - b.name.split('/').length)[0];
      if (!idx) throw new Error('index.html tidak ditemukan di dalam zip.');
      const root = idx.name.slice(0, idx.name.length - 'index.html'.length);
      const files = all.filter(e => e.name.startsWith(root)).map(e => Object.assign(e, { rel: e.name.slice(root.length) })).filter(e => wanted(e.rel));
      if (!files.length) throw new Error('Tidak ada file website di dalam zip.');

      msg('Membuka & menghitung ' + files.length + ' file…');
      const manifest = {}, blobs = new Map(); let total = 0;
      for (let i = 0; i < files.length; i++) {
        const e = files[i], data = await readEntry(buf, e);
        const h = hex(await crypto.subtle.digest('SHA-256', data));
        const ext = e.rel.split('.').pop().toLowerCase();
        manifest[e.rel] = { h, t: (MIME[ext] || 'application/octet-stream') + (/^(html?|css|js|mjs|txt|csv|md|json|svg|xml)$/.test(ext) ? '; charset=utf-8' : ''), s: data.length };
        blobs.set(h, data); total += data.length;
        bar(0.25 * (i + 1) / files.length);
      }

      msg('Memeriksa file yang sudah ada…');
      const known = new Set();
      try { (await sb('/rest/v1/site_versions?select=manifest&order=id.desc&limit=10')).forEach(v => Object.values(v.manifest || {}).forEach(x => { if (x && x.h) known.add(x.h); })); } catch (e) { if (/Tabel belum ada|Ditolak/.test(e.message)) throw e; }
      const todo = [...blobs.keys()].filter(h => !known.has(h));
      let done = 0;
      const queue = todo.slice();
      const worker = async () => {
        while (queue.length) {
          const h = queue.shift();
          for (let a = 0; ; a++) { try { await putBlob(h, blobs.get(h)); break; } catch (e) { if (a >= 2 || /Ditolak|Bucket|Sesi/.test(e.message)) throw e; await new Promise(r => setTimeout(r, 600)); } }
          done++; msg('Mengunggah file ' + done + ' / ' + todo.length + '…'); bar(0.25 + 0.65 * done / Math.max(1, todo.length));
        }
      };
      if (todo.length) await Promise.all([worker(), worker(), worker(), worker()]);

      msg('Mengaktifkan versi baru…'); bar(0.95);
      let finalM = Object.assign({}, manifest);
      if (ganti) finalM.__meta__ = { replace: true };
      else {
        // Update: gabungkan dengan versi aktif (file di zip menimpa, file lain tetap)
        try {
          const st = await sb('/rest/v1/site_state?id=eq.1&select=active_version');
          const av = st && st[0] ? st[0].active_version : null;
          if (av != null) {
            const pv = await sb('/rest/v1/site_versions?id=eq.' + av + '&select=manifest');
            const pm = pv && pv[0] ? pv[0].manifest || {} : {};
            finalM = Object.assign({}, pm, manifest);
            if (pm.__meta__) finalM.__meta__ = pm.__meta__;
          }
        } catch (e) { /* tanpa versi aktif: pakai isi zip saja */ }
      }
      const vals = Object.keys(finalM).filter(k => k !== '__meta__').map(k => finalM[k]);
      const fcount = vals.length, ftotal = vals.reduce((a, x) => a + (x.s || 0), 0);
      const label = (ganti ? '[Ganti] ' : '[Update] ') + f.name.replace(/\.zip$/i, '') + ' · ' + new Date().toLocaleString('id-ID');
      const ins = await sb('/rest/v1/site_versions', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ label, file_count: fcount, total_bytes: ftotal, manifest: finalM }) });
      await sb('/rest/v1/site_state?id=eq.1', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active_version: ins[0].id, updated_at: new Date().toISOString() }) });
      let bersih = '';
      if (lsGet(AUTO_KEY, '1') === '1') { try { msg('Membersihkan versi lama…'); bar(0.98); const r = await prune(+lsGet(KEEP_KEY, '3') || 3); if (r.versi || r.file) bersih = ` Versi lama dibersihkan: ${r.versi} versi, ${fmtMB(r.bytes)} kembali.`; } catch (e) { bersih = ' (Pembersihan versi lama gagal: ' + e.message + ')'; } }
      bar(1); msg('Selesai. ' + files.length + ' file dari zip ' + (ganti ? 'menggantikan semua.' : 'ditambahkan / ditimpa.') + bersih + ' Memuat ulang…');
      setTimeout(() => location.reload(), 900);
    } catch (e) {
      busy = false; $('#updGo').disabled = false; bar(null); msg(e.message || String(e), true);
    }
  }
})();
