/* CHAT PRIBADI + GRUP (v21), layar penuh di #dm. Butuh dm-setup.sql + dm-v2-setup.sql.
   Memakai: rpc, chat, tokenNow, isOwner, dlg, closeDlg, esc, fmtText, fmtTime, nameHtml, avaHtml, avaInit, loadPps, OWNER_NAME, useDb, $, route (app.js), needLogin (saldo.js), stkAttach + stkHydrate (stiker.js). */
'use strict';

const DM = { tab: 'chat', mode: null, key: null, last: 0, timer: 0, listTimer: 0, badgeTimer: 0, busy: false, info: null, poll: null, reply: null };
const DM_TOPIK = [
  ['🐞 Bug / error', 'Halo admin, saya menemukan bug / error.\nYang terjadi: \nDi halaman: \nLangkah sebelum error: '],
  ['💰 Saldo tidak masuk', 'Halo admin, saldo saya tidak masuk setelah top-up.\nID transaksi (TU-…): \nNominal: \nWaktu bayar: '],
  ['🛒 Premium error', 'Halo admin, ada masalah dengan pembelian aplikasi premium.\nID transaksi (BL-…): \nProduk / paket: \nMasalahnya: '],
  ['❓ Lainnya', 'Halo admin, saya mau tanya / lapor: ']
];
const dmLogged = () => !!(chat || isOwner());
const dmTime = w => new Date(w).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const dmDay = w => { const d = new Date(w), n = new Date(); return d.toDateString() === n.toDateString() ? dmTime(w) : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }); };
const dmPps = async a => {   // loadPps hanya memproses 20 akun per panggilan, jadi dipecah supaya foto anggota grup besar ikut muncul
  const seen = new Set(), items = [];
  for (const x of a) { if (x && x.pv > 0 && !seen.has(+x.uid)) { seen.add(+x.uid); items.push({ uid: +x.uid, pv: +x.pv }); } }
  for (let i = 0; i < items.length; i += 20) { try { await loadPps(items.slice(i, i + 20)); } catch (e) { /* foto menyusul */ } }
};
/* foto grup: disimpan di Supabase (sudah dikompres 1/4), cache di memori per versi */
const GPP = {};
const grupAva = (id, nama, pv) => { const c = GPP[id]; return `<span class="ava" data-gid="${id}">${c && c.src && c.v >= (pv || 0) ? `<img src="${c.src}" alt="">` : `<i>${avaInit(nama || '#')}</i>`}</span>`; };
async function loadGpps(list) {
  const want = new Map();
  for (const x of list) { if (x && x.pv > 0 && !(GPP[x.id] && GPP[x.id].v >= x.pv)) want.set(x.id, Math.max(x.pv, want.get(x.id) || 0)); }
  const ids = [...want.keys()];
  for (let i = 0; i < ids.length; i += 10) {
    const part = ids.slice(i, i + 10);
    try {
      const r = await rpc('grup_pp_ambil', { p_token: tokenNow(), p_ids: part });
      for (const id of part) {
        const d = r.pp && r.pp[id]; if (!d) continue;
        GPP[id] = { v: want.get(id), src: d };
        document.querySelectorAll(`.ava[data-gid="${id}"]`).forEach(el => { el.innerHTML = `<img src="${d}" alt="">`; });
      }
    } catch (e) { /* menyusul */ }
  }
}
// foto grup: potong persegi tengah, kecilkan jadi 1/4 resolusi (maks 512 px), simpan sebagai webp
async function grupPpData(file) {
  const img = await new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('baca')); }; i.src = u; });
  const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h);
  const out = Math.min(512, Math.max(Math.round(side * 0.25), Math.min(128, side)));
  const c = document.createElement('canvas'); c.width = c.height = out;
  const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, out, out); cx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out); // v93: latar putih
  let d = c.toDataURL('image/webp', 0.85);
  if (d.length > 140000) d = c.toDataURL('image/jpeg', 0.7);
  if (d.length > 145000) throw new Error('besar');
  return d;
}
/* kirim file di grup: diunggah lewat Edge Function grup-upload ke droptocdn (bukan Supabase), maks 25 MB, hilang 7 hari */
const GRUP_UP = (cfg.SUPABASE_URL || '') + '/functions/v1/grup-upload';
const GRUP_MAX = 25 * 1024 * 1024;
async function grupUpload(file, tgt, onProg) {
  if (typeof tgt !== 'object') tgt = { grup: tgt };
  const h = { apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  return new Promise(ok => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', GRUP_UP);
    Object.keys(h).forEach(k => xhr.setRequestHeader(k, h[k]));
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProg) onProg(e.loaded / e.total); };
    xhr.onerror = () => ok({ error: 'jaringan' });
    xhr.ontimeout = () => ok({ error: 'jaringan' });
    xhr.onload = () => {
      if (xhr.status === 404) return ok({ error: 'edge_belum' });
      if (xhr.status === 401 || xhr.status === 403) return ok({ error: 'edge_jwt' });
      let j = null; try { j = JSON.parse(xhr.responseText); } catch (e) { return ok({ error: 'balasan_aneh' }); }
      if (j.error) return ok({ error: j.error, msg: j.detail ? 'Fungsi grup-upload bermasalah: ' + j.detail : '' });
      let body = null; try { body = JSON.parse(j.raw); } catch (e) { /* bukan JSON */ }
      if (!(j.status >= 200 && j.status < 300)) return ok({ error: 'ditolak', msg: `droptocdn menolak (${j.status}). ${String((body && (body.message || body.error)) || j.raw || '').slice(0, 120)}` });
      const url = pickUrl(body) || (/^https:\/\/\S+$/.test(String(j.raw).trim()) ? String(j.raw).trim() : null);
      ok(url ? { url } : { error: 'ditolak', msg: 'Upload berhasil tapi alamat file tidak terbaca dari balasan droptocdn.' });
    };
    const fd = new FormData(); fd.append('file', file, file.name || 'file'); fd.append('token', tokenNow() || ''); if (tgt.grup) fd.append('grup', String(tgt.grup)); if (tgt.dengan) fd.append('dengan', tgt.dengan);
    xhr.send(fd);
  });
}
const fmtSize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
function fileKind(f) {
  const t = String(f.tipe || '').toLowerCase(), n = String(f.nama || '').toLowerCase();
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|avif)$/.test(n)) return 'img';
  if (t.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|opus|aac|flac)$/.test(n)) return 'audio';
  if (t.startsWith('video/') || /\.(mp4|webm|mkv|mov|3gp)$/.test(n)) return 'video';
  return 'file';
}
function fileHtml(f) {
  const u = esc(f.url), n = esc(f.nama), k = fileKind(f), sz = fmtSize(f.ukuran || 0), tail = `${sz} · hilang 7 hari`;
  if (k === 'img') return `<a class="dm-fimg-a" href="${u}" target="_blank" rel="noopener noreferrer"><img class="dm-fimg" src="${u}" alt="${n}" loading="lazy"></a><small class="dm-fmeta">${n} · ${tail}</small>`;
  if (k === 'audio') return `<div class="dm-faud"><b>🎵 ${n}</b><audio controls preload="none" src="${u}"></audio><small class="dm-fmeta">${tail}</small></div>`;
  if (k === 'video') return `<video class="dm-fimg" controls preload="metadata" src="${u}"></video><small class="dm-fmeta">${n} · ${tail}</small>`;
  const ext = (String(f.nama).match(/\.([a-z0-9]{1,5})$/i) || [, ''])[1].toLowerCase();
  const ic = { apk: '📱', zip: '🗜️', rar: '🗜️', '7z': '🗜️', pdf: '📕', doc: '📝', docx: '📝', xls: '📊', xlsx: '📊', ppt: '📊', pptx: '📊', txt: '📄' }[ext] || '📎';
  return `<a class="dm-file" href="${u}" target="_blank" rel="noopener noreferrer" download="${n}"><span class="dm-fic" aria-hidden="true">${ic}</span><span><b>${n}</b><small>${tail} · ketuk untuk unduh</small></span></a>${ext === 'apk' ? '<small class="dm-fwarn">⚠ File APK: pasang hanya kalau kamu percaya pengirimnya.</small>' : ''}`;
}
const dmErr = r => r.msg ? r.msg : r.error === 'diblokir' ? `Kamu sedang diblokir sekitar ${r.sisa || '?'} menit. Chat ke admin (@MochiLyn) tetap bisa.`
  : r.error === 'batas_harian_grup' ? `Batas harian grup tercapai (${r.pesan || 0} pesan / ${r.kata || 0} kata hari ini; maks 5.000 pesan atau 50.000 kata). Lanjut besok.`
  : ({
    sesi_habis: 'Sesi habis. Masuk lagi.', user_tidak_ada: 'Username itu tidak ditemukan.', tidak_bisa_diri_sendiri: 'Tidak bisa untuk diri sendiri.',
    terlalu_cepat: 'Terlalu cepat, tunggu beberapa detik.', terlalu_banyak: 'Terlalu banyak pesan. Coba lagi beberapa menit lagi.', pesan_tidak_valid: 'Pesan kosong atau lebih dari 500 karakter.',
    stiker_kedaluwarsa: 'Stiker ini sudah kedaluwarsa.', stiker_tidak_ada: 'Stiker ini sudah dihapus.', stiker_tidak_valid: 'Stiker tidak valid.',
    alias_tidak_valid: 'Alias 1 sampai 30 karakter.', batas_kontak: 'Kontak penuh (maks 300).', nama_grup_tidak_valid: 'Nama grup 1 sampai 40 karakter.',
    batas_grup: 'Kamu sudah membuat 20 grup (batas maksimum).', terlalu_sering: 'Terlalu sering. Coba lagi nanti.', grup_tidak_ada: 'Grup tidak ditemukan.',
    bukan_anggota: 'Kamu bukan anggota grup ini.', bukan_admin_grup: 'Hanya admin grup yang boleh.', grup_penuh: 'Grup penuh (maks 100 anggota).',
    sudah_anggota: 'Sudah jadi anggota.', gunakan_keluar: 'Untuk keluar dari grup pakai tombol Keluar grup.',
    file_terlalu_besar: 'File terlalu besar (maks 25 MB).', url_tidak_diizinkan: 'Alamat file dari droptocdn tidak dikenali. Owner bisa menyesuaikan di ⚙ pengaturan stiker.', url_tidak_valid: 'Alamat file tidak valid.',
    kunci_kosong: 'Kirim file belum aktif: owner belum mengisi API key droptocdn (tombol ⚙ di panel stiker).', nama_file_kosong: 'Nama file kosong.',
    edge_belum: 'Fungsi upload belum dipasang. Pasang Edge Function “grup-upload” di Supabase (README bagian S).', edge_jwt: 'Fungsi grup-upload menolak: matikan “Enforce JWT Verification” di pengaturan fungsinya.',
    jaringan: 'Upload gagal: koneksi terputus atau diblokir. Coba lagi.', balasan_aneh: 'Fungsi grup-upload memberi balasan tidak dikenal; deploy ulang dengan isi file terbaru.',
    gambar_tidak_valid: 'Gambar tidak valid.', gambar_terlalu_besar: 'Gambar terlalu besar.', server_gagal: 'Fungsi upload bermasalah.', database_gagal: 'Database gagal dihubungi dari fungsi upload.'
  }[r.error] || 'Gagal. Pastikan dm-setup.sql dan dm-v2-setup.sql sudah dijalankan.');
const stkImg = c => /^s\d{2,3}$/.test(c)
  ? `<img class="stk" src="img/stiker/${c}.jpg" alt="Stiker" loading="lazy" onerror="this.replaceWith(document.createTextNode('[stiker]'))">`
  : `<img class="stk stk-lazy" data-sk="${esc(c)}" alt="Stiker" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">`;
const dmLabel = (username, role, alias) => alias ? `${esc(alias)} <small class="dm-un">@${esc(username)}</small>` : nameHtml(username, role);
const dmPrev = x => x.stiker ? '[stiker]' : x.file_nama ? '📎 ' + esc(String(x.file_nama).slice(0, 40)) : esc(String(x.isi || '').slice(0, 60));

/* ---------- lencana belum dibaca di tombol atas ---------- */
async function dmBadge() {
  clearTimeout(DM.badgeTimer);
  const btn = $('#dmBtn'), b = $('#dmBadge');
  if (btn) btn.hidden = !useDb;
  if (useDb && dmLogged() && !document.hidden) {
    try {
      const r = await rpc('dm_belum', { p_token: tokenNow() });
      if (b && r && typeof r.belum === 'number') { b.textContent = r.belum > 99 ? '99+' : String(r.belum); b.hidden = r.belum === 0; }
    } catch (e) { /* abaikan, coba lagi nanti */ }
  } else if (b && !dmLogged()) b.hidden = true;
  DM.badgeTimer = setTimeout(dmBadge, document.hidden ? 60000 : 25000);
}

/* ---------- dialog layar penuh ---------- */
function dmStop() { clearTimeout(DM.timer); clearTimeout(DM.listTimer); DM.timer = DM.listTimer = 0; DM.mode = null; DM.key = null; DM.poll = null; DM.reply = null; }
const dmBack = () => { if (DM.mode) dmList(); else closeDlg('dmDlg'); };
function dmEnsure() {
  const d = dlg('dmDlg', '<div class="dm-top"><button type="button" class="chat-x" id="dmX" aria-label="Kembali">←</button><strong id="dmTitle">Chat pribadi</strong><button type="button" class="call-pill" hidden>📞 Dalam panggilan</button></div><div id="dmMain" class="dm-main"></div>', 'dm');
  d.onDlgClose = () => { dmStop(); dmBadge(); if (location.hash === '#dm') { history.replaceState(null, '', '#'); route(); } };
  $('#dmX').onclick = dmBack;
  return d;
}
function dmOpenFs(tab) {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk memakai chat pribadi.');
  if (tab) DM.tab = tab;
  dmEnsure(); dmList();
}
const dmOpen = () => { location.hash = '#dm'; };

/* ---------- daftar: Chat | Grup | Kontak ---------- */
function dmList() {
  dmStop();
  const main = $('#dmMain'); if (!main) return;
  $('#dmX').onclick = dmBack;
  $('#dmTitle').textContent = 'Chat pribadi';
  main.innerHTML = `<div class="dm-tabs">${[['chat', 'Chat'], ['grup', 'Grup'], ['kontak', 'Kontak']].map(([k, n]) => `<button type="button" data-tab="${k}" class="${DM.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div id="dmPane" class="dm-pane"></div>
    <p class="hint dm-foot">Chat pribadi dan grup otomatis terhapus setelah 7 hari.</p>`;
  main.onclick = dmListClick;
  dmScaffold();
  dmFill();
  const tick = () => { DM.listTimer = setTimeout(async () => { if (!DM.mode && $('#dmPane') && $('#dmDlg').open) { if (!document.hidden) await dmFill(); tick(); } }, 8000); };
  tick();
}
function dmScaffold() {
  const pane = $('#dmPane'), owner = isOwner();
  if (DM.tab === 'chat') {
    pane.innerHTML = `${owner ? '' : `<div class="dm-admin"><b>Butuh bantuan? Chat admin (@MochiLyn)</b><div class="dm-chips">${DM_TOPIK.map((t, i) => `<button type="button" class="mini" data-topik="${i}">${esc(t[0])}</button>`).join('')}</div></div>`}
      <form id="dmNew" class="dm-new"><input id="dmTo" placeholder="Chat ke username atau ID (#5)…" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="30"><button class="mini">Mulai</button></form>
      <p class="err" id="dmNewErr" role="alert"></p><div id="dmNewCard"></div><ul class="dm-ul" id="dmUl"><li class="note">Memuat…</li></ul>`;
    $('#dmNew').onsubmit = e => { e.preventDefault(); idKartu($('#dmNewCard'), $('#dmTo').value, { aksi: 'Mulai chat', ok: u => dmThread(u) }); };
  } else if (DM.tab === 'grup') {
    pane.innerHTML = `<div class="row"><button type="button" class="btn" id="dmGNew">+ Buat grup</button></div>
      <form id="dmGForm" class="dm-gform" hidden>
        <label class="fld">Nama grup<input id="dmGName" maxlength="40" autocomplete="off" required></label>
        <label class="fld">Anggota (username atau ID, pisahkan dengan koma atau spasi)<textarea id="dmGMem" rows="2" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="mis. budi, #5, sari"></textarea></label>
        <p class="hint">Batas grup: 5.000 pesan atau 50.000 kata per hari, maks 100 anggota. Kamu jadi admin grup.</p>
        <p class="err" id="dmGErr" role="alert"></p>
        <div class="row"><button type="button" class="btn ghost" id="dmGCancel">Batal</button><button class="btn" id="dmGGo">Buat</button></div></form>
      <ul class="dm-ul" id="dmUl"><li class="note">Memuat…</li></ul>`;
    $('#dmGNew').onclick = () => { $('#dmGForm').hidden = false; $('#dmGName').focus(); };
    $('#dmGCancel').onclick = () => { $('#dmGForm').hidden = true; };
    $('#dmGForm').onsubmit = async e => {
      e.preventDefault();
      const nama = $('#dmGName').value.trim(), mem = (await Promise.all($('#dmGMem').value.split(/[\s,;]+/).map(s => idUser(s)))).filter(Boolean);
      $('#dmGErr').textContent = ''; $('#dmGGo').disabled = true;
      try {
        const r = await rpc('grup_buat', { p_token: tokenNow(), p_nama: nama, p_anggota: mem });
        if (r.error) { $('#dmGErr').textContent = dmErr(r); $('#dmGGo').disabled = false; return; }
        if (r.tidak_ditemukan && r.tidak_ditemukan.length) kabar('Username tidak ditemukan, tidak ditambahkan: ' + r.tidak_ditemukan.join(', '));
        dmGrup(r.id, nama);
      } catch (x) { $('#dmGErr').textContent = 'Gagal membuat grup.'; $('#dmGGo').disabled = false; }
    };
  } else {
    pane.innerHTML = `<form id="dmKForm" class="dm-new dm-kform"><input id="dmKU" placeholder="Username atau ID (#5)" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="30" required><input id="dmKA" placeholder="Alias (nama panggilan)" autocomplete="off" maxlength="30" required><button class="mini">Simpan</button></form>
      <p class="err" id="dmKErr" role="alert"></p><div id="dmKCard"></div><ul class="dm-ul" id="dmUl"><li class="note">Memuat…</li></ul>`;
    const kSimpan = async u => {
      try {
        const r = await rpc('dm_kontak_simpan', { p_token: tokenNow(), p_username: u, p_alias: $('#dmKA').value });
        if (r.error) { $('#dmKErr').textContent = dmErr(r); return; }
        $('#dmKErr').textContent = ''; $('#dmKU').value = ''; $('#dmKA').value = ''; dmFill();
      } catch (x) { $('#dmKErr').textContent = 'Gagal menyimpan kontak.'; }
    };
    $('#dmKForm').onsubmit = e => { e.preventDefault(); $('#dmKErr').textContent = ''; idKartu($('#dmKCard'), $('#dmKU').value, { aksi: 'Simpan kontak', ok: kSimpan }); };
  }
}
async function dmFill() {
  const ul = $('#dmUl'); if (!ul) return;
  const tab = DM.tab;
  try {
    if (tab === 'chat') {
      const r = await rpc('dm_daftar', { p_token: tokenNow() }); if (r.error) throw new Error(r.error);
      if (DM.tab !== tab || !$('#dmUl')) return;
      const a = r.daftar || [];
      $('#dmUl').innerHTML = a.length ? a.map(x => `<li class="dm-row" data-n="${esc(x.username)}">${avaHtml(x.uid, x.username)}<div class="dm-rt"><b>${dmLabel(x.username, x.role, x.alias)}</b>${x.belum > 0 ? ` <span class="dm-badge">${x.belum}</span>` : ''}<br><small>${x.saya ? 'Kamu: ' : ''}${dmPrev(x)}</small></div><time>${esc(dmDay(x.waktu))}</time></li>`).join('')
        : '<li class="note">Belum ada percakapan. Mulai dari username, kontak, atau tombol bantuan admin di atas.</li>';
      dmPps(a);
    } else if (tab === 'grup') {
      const r = await rpc('grup_daftar', { p_token: tokenNow() }); if (r.error) throw new Error(r.error);
      if (DM.tab !== tab || !$('#dmUl')) return;
      const a = r.grup || [];
      $('#dmUl').innerHTML = a.length ? a.map(x => `<li class="dm-row" data-g="${x.id}" data-gn="${esc(x.nama)}">${grupAva(x.id, x.nama, x.pv)}<div class="dm-rt"><b>${esc(x.nama)}</b>${x.belum > 0 ? ` <span class="dm-badge">${x.belum}</span>` : ''}<br><small>${x.waktu ? esc(x.dari_nama) + ': ' + dmPrev(x) : x.jumlah + ' anggota'}</small></div><time>${x.waktu ? esc(dmDay(x.waktu)) : ''}</time></li>`).join('')
        : '<li class="note">Belum ada grup. Tekan “+ Buat grup”.</li>';
      loadGpps(a.map(x => ({ id: x.id, pv: x.pv })));
    } else {
      const r = await rpc('dm_kontak_daftar', { p_token: tokenNow() }); if (r.error) throw new Error(r.error);
      if (DM.tab !== tab || !$('#dmUl')) return;
      const a = r.kontak || [];
      $('#dmUl').innerHTML = a.length ? a.map(x => `<li class="dm-row" data-n="${esc(x.username)}">${avaHtml(x.uid, x.username)}<div class="dm-rt"><b>${esc(x.alias)}</b><br><small>@${esc(x.username)}</small></div><button type="button" class="mini" data-kedit="${esc(x.username)}" data-ka="${esc(x.alias)}">Alias</button><button type="button" class="mini" data-khapus="${esc(x.username)}">Hapus</button></li>`).join('')
        : '<li class="note">Belum ada kontak. Simpan username dengan alias supaya mudah dikenali.</li>';
      dmPps(a);
    }
  } catch (e) { const u = $('#dmUl'); if (u && !u.querySelector('[data-n],[data-g]')) u.innerHTML = '<li class="err">Gagal memuat. Pastikan dm-setup.sql dan dm-v2-setup.sql sudah dijalankan.</li>'; }
}
async function dmListClick(e) {
  const tb = e.target.closest('button[data-tab]');
  if (tb) { DM.tab = tb.dataset.tab; return dmList(); }
  const tp = e.target.closest('button[data-topik]');
  if (tp) return dmThread('MochiLyn', DM_TOPIK[+tp.dataset.topik][1]);
  const ke = e.target.closest('button[data-kedit]');
  if (ke) {
    const a = prompt(`Alias untuk @${ke.dataset.kedit}:`, ke.dataset.ka); if (a === null || !a.trim()) return;
    const r = await rpc('dm_kontak_simpan', { p_token: tokenNow(), p_username: ke.dataset.kedit, p_alias: a.trim() });
    if (r.error) kabar(dmErr(r)); else dmFill();
    return;
  }
  const kh = e.target.closest('button[data-khapus]');
  if (kh) { if ((await konfirm('Hapus dari kontak? (chat tidak ikut terhapus)'))) { await rpc('dm_kontak_hapus', { p_token: tokenNow(), p_username: kh.dataset.khapus }); dmFill(); } return; }
  const li = e.target.closest('li[data-n],li[data-g]'); if (!li) return;
  if (li.dataset.g) dmGrup(+li.dataset.g, li.dataset.gn); else dmThread(li.dataset.n);
}

/* ---------- kotak ketik + stiker (dipakai chat pribadi dan grup) ---------- */
function dmComposer(draft, send, attach) {
  $('#dmComp').innerHTML = `<div id="dmReply" class="reply-bar" hidden><span id="dmReplyTxt"></span><button type="button" id="dmReplyX" aria-label="Batal membalas">×</button></div><p class="err" id="dmErr" role="alert"></p><p class="hint" id="dmUp" hidden></p><div id="dmStk" class="stk-wrap" hidden></div>
    <form id="dmForm" class="dm-form">${attach ? '<button type="button" class="stk-btn" id="dmAttach" aria-label="Kirim file" title="Kirim file (maks 25 MB, hilang 7 hari)">📎</button><input type="file" id="dmFile" hidden>' : ''}<button type="button" class="stk-btn" id="dmStkBtn" aria-label="Pilih stiker">Stiker</button><textarea id="dmTxt" rows="1" maxlength="500" placeholder="Tulis pesan…" aria-label="Pesan"></textarea><button class="btn" id="dmSend">Kirim</button></form>`;
  const t = $('#dmTxt');
  if (draft) t.value = draft;
  const go = async (isi, stiker) => {
    if (DM.busy) return;
    DM.busy = true; $('#dmSend').disabled = true; $('#dmErr').textContent = '';
    try {
      const r = await send(isi, stiker);
      if (r.error) { $('#dmErr').textContent = dmErr(r); if (r.error === 'sesi_habis' && !isOwner()) saveChat(null); }
      else { if (!stiker) t.value = ''; t.style.height = ''; $('#dmStk').hidden = true; dmClearReply(); if (DM.poll) DM.poll(false); }
    } catch (x) { const er = $('#dmErr'); if (er) er.textContent = 'Gagal mengirim. Coba lagi.'; }
    DM.busy = false; const s = $('#dmSend'); if (s) { s.disabled = false; t.focus(); }
  };
  $('#dmForm').onsubmit = e => { e.preventDefault(); const isi = t.value.trim(); if (isi) go(isi, null); };
  t.addEventListener('input', () => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; });
  t.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !/Mobi|Android/i.test(navigator.userAgent)) { e.preventDefault(); $('#dmForm').requestSubmit(); } });
  $('#dmReplyX').onclick = dmClearReply;
  stkAttach($('#dmStk'), $('#dmStkBtn'), code => go('', code));
  if (attach) {
    $('#dmAttach').onclick = () => $('#dmFile').click();
    $('#dmFile').onchange = async () => {
      const f = $('#dmFile').files[0]; $('#dmFile').value = '';
      if (!f || DM.busy) return;
      if (f.size > GRUP_MAX) { $('#dmErr').textContent = 'File terlalu besar (maks 25 MB).'; return; }
      DM.busy = true; $('#dmSend').disabled = true; $('#dmAttach').disabled = true; $('#dmErr').textContent = '';
      const up = $('#dmUp'); up.hidden = false; up.textContent = `Mengunggah ${f.name}… 0%`;
      try {
        const r = await attach(f, p => { const u = $('#dmUp'); if (u) u.textContent = `Mengunggah ${f.name}… ${Math.round(p * 100)}%`; }, t.value.trim());
        const er = $('#dmErr');
        if (r.error) { if (er) er.textContent = dmErr(r); if (r.error === 'sesi_habis' && !isOwner()) saveChat(null); }
        else { t.value = ''; t.style.height = ''; dmClearReply(); if (DM.poll) DM.poll(false); }
      } catch (x) { const er = $('#dmErr'); if (er) er.textContent = 'Gagal mengirim file. Coba lagi.'; }
      const u2 = $('#dmUp'); if (u2) u2.hidden = true;
      DM.busy = false; const s = $('#dmSend'), a = $('#dmAttach'); if (s) s.disabled = false; if (a) a.disabled = false;
    };
  }
  t.focus();
}
function dmSetReply(r) {
  DM.reply = r; const bar = $('#dmReply'); if (!bar) return;
  $('#dmReplyTxt').textContent = `Membalas ${r.nama}: ${r.teks}`; bar.hidden = false;
  const t = $('#dmTxt'); if (t) t.focus();
}
function dmClearReply() { DM.reply = null; const bar = $('#dmReply'); if (bar) bar.hidden = true; }
const dmSnip = m => m.stiker ? '[stiker]' : m.file ? '📎 ' + m.file.nama : String(m.isi || '').slice(0, 80);
function dmBoxClick(e) {
  const b = e.target.closest('.dm-rp'); if (!b) return;
  dmSetReply({ id: +b.dataset.rid, nama: b.dataset.rn, teks: b.dataset.rt });
}
function dmTicks(n) { document.querySelectorAll('#dmBox .dm-tick').forEach(x => { if (+x.dataset.id <= n) { x.textContent = '✓✓'; x.classList.add('read'); } }); }
function dmBody(m) {
  if (m.stiker) return stkImg(m.stiker);
  if (m.file) return fileHtml(m.file) + (m.isi ? `<p>${fmtText(m.isi)}</p>` : '');
  return `<p>${fmtText(m.isi)}</p>`;
}
function dmAppend(msgs, group) {
  const box = $('#dmBox'); if (!box) return [];
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 90 || DM.last === 0;
  const pp = [];
  msgs.forEach(m => {
    if (m.id <= DM.last) return;
    DM.last = m.id;
    const time = `<small>${esc(dmTime(m.waktu))}${m.saya && !group ? ` <span class="dm-tick" data-id="${m.id}">✓</span>` : ''}</small><button type="button" class="dm-rp" data-rid="${m.id}" data-rn="${esc(m.nama || (m.saya ? 'Kamu' : ''))}" data-rt="${esc(dmSnip(m))}" aria-label="Balas pesan" title="Balas">↩</button>`;
    const q = m.balas ? `<div class="dm-q"><b>${esc(m.balas.nama)}</b><span>${esc(m.balas.teks || '')}</span></div>` : '';
    if (group && !m.saya) { pp.push(m); box.insertAdjacentHTML('beforeend', `<div class="dm-gm">${avaHtml(m.uid, m.nama)}<div class="dm-m theirs${m.stiker ? ' stk-only' : ''}"><b class="dm-sn">${nameHtml(m.nama, m.role)}</b>${q}${dmBody(m)}${time}</div></div>`); }
    else box.insertAdjacentHTML('beforeend', `<div class="dm-m ${m.saya ? 'mine' : 'theirs'}${m.stiker ? ' stk-only' : ''}">${q}${dmBody(m)}${time}</div>`);
  });
  if (stick) box.scrollTop = box.scrollHeight;
  if (typeof stkHydrate === 'function') stkHydrate();
  return pp;
}

/* ---------- satu percakapan pribadi ---------- */
async function dmThread(dengan, draft) {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk memakai chat pribadi.');
  if (!$('#dmDlg') || !$('#dmDlg').open) dmEnsure();
  dmStop();
  const shown = dengan.replace(/^@/, ''), isAdmin = shown.toLowerCase() === 'mochilyn';
  DM.mode = 'dm'; DM.key = shown; DM.last = 0;
  $('#dmX').onclick = dmBack;
  const main = $('#dmMain'); main.onclick = null;
  $('#dmTitle').textContent = 'Chat pribadi';
  main.innerHTML = `<div class="dm-head" id="dmHead"><span class="ava"><i>${avaInit(shown)}</i></span><div class="dm-ht"><b>${isAdmin ? nameHtml(OWNER_NAME, 'owner') : esc(shown)}</b></div></div>
    <div class="dm-box" id="dmBox" aria-live="polite"><p class="note" id="dmEmpty">Memuat…</p></div><div id="dmComp" class="dm-comp"></div>`;
  $('#dmBox').onclick = dmBoxClick;
  let info = null;
  const head = () => {
    const h = $('#dmHead'); if (!h || !info) return;
    h.innerHTML = `${avaHtml(info.uid, info.dengan)}<div class="dm-ht"><b>${dmLabel(info.dengan, info.role, info.alias)}</b></div><button type="button" class="mini" id="dmCall" title="Telepon" aria-label="Telepon">📞</button>${info.role === 'owner' ? '' : '<button type="button" class="mini" id="dmGive" title="Kirim Saldo Mochi" aria-label="Kirim Saldo Mochi">💸</button>'}<button type="button" class="mini" id="dmFav">${info.alias ? '✎ Alias' : '☆ Simpan kontak'}</button>`;
    const gv = $('#dmGive'); if (gv) gv.onclick = () => saldoKirim(info.dengan);
    $('#dmCall').onclick = () => callStart('pribadi', { p_dengan: info.dengan });
    $('#dmFav').onclick = async () => {
      const a = prompt(info.alias ? 'Ubah alias (kosongkan untuk hapus dari kontak):' : `Alias untuk @${info.dengan}:`, info.alias || info.dengan); if (a === null) return;
      const v = a.trim();
      try {
        const r = v ? await rpc('dm_kontak_simpan', { p_token: tokenNow(), p_username: info.dengan, p_alias: v }) : (info.alias ? await rpc('dm_kontak_hapus', { p_token: tokenNow(), p_username: info.dengan }) : {});
        if (r.error) return kabar(dmErr(r));
        info.alias = v || null; head();
      } catch (x) { kabar('Gagal menyimpan kontak.'); }
    };
    dmPps([info]);
  };
  const poll = async first => {
    clearTimeout(DM.timer);
    if (DM.mode !== 'dm' || DM.key !== shown || !$('#dmDlg').open) return;
    try {
      const r = await rpc('dm_baca', { p_token: tokenNow(), p_dengan: shown, p_sesudah: DM.last, p_batas: 60 });
      if (DM.mode !== 'dm' || DM.key !== shown) return;
      if (r.error) { if (first) { const em = $('#dmEmpty'); if (em) em.outerHTML = `<p class="err">${esc(dmErr(r))}</p>`; } }
      else {
        const hadInfo = !!info; info = { dengan: r.dengan, uid: r.uid, pv: r.pv, role: r.role, alias: r.alias };
        if (!hadInfo) head();
        const em = $('#dmEmpty'); if (em) em.remove();
        dmAppend(r.pesan || [], false);
        if (first && !(r.pesan || []).length) $('#dmBox').innerHTML = `<p class="note" id="dmEmpty">${isAdmin ? 'Tulis masalahmu di bawah, admin akan membalas di sini.' : 'Belum ada pesan. Mulai percakapan di bawah.'}</p>`;
        dmTicks(r.dibaca_sampai || 0);
      }
    } catch (e) { /* koneksi putus: coba lagi */ }
    if (DM.mode === 'dm' && DM.key === shown && $('#dmDlg').open) DM.timer = setTimeout(() => poll(false), document.hidden ? 8000 : 3500);
  };
  DM.poll = poll;
  dmComposer(draft, (isi, stiker) => rpc('dm_kirim', { p_token: tokenNow(), p_ke: shown, p_isi: isi, p_stiker: stiker || null, p_balas: DM.reply ? DM.reply.id : null }), async (file, prog, caption) => {
    const u = await grupUpload(file, { dengan: shown }, prog);
    if (u.error) return u;
    return rpc('dm_kirim_file', { p_token: tokenNow(), p_ke: shown, p_url: u.url, p_nama: file.name, p_ukuran: file.size, p_tipe: file.type || '', p_isi: caption || '', p_balas: DM.reply ? DM.reply.id : null });
  });
  poll(true);
}

/* ---------- grup ---------- */
async function dmGrup(id, nama) {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk memakai grup.');
  if (!$('#dmDlg') || !$('#dmDlg').open) dmEnsure();
  dmStop();
  DM.mode = 'grup'; DM.key = id; DM.last = 0; DM.info = null;
  $('#dmX').onclick = dmBack;
  const main = $('#dmMain'); main.onclick = null;
  main.innerHTML = `<div class="dm-head"><span class="ava" data-gid="${id}"><i>${avaInit(nama || '#')}</i></span><div class="dm-ht"><b id="dmGTitle">${esc(nama || 'Grup')}</b><small id="dmGSub"></small></div><button type="button" class="mini" id="dmGCall" title="Telepon grup" aria-label="Telepon grup">📞</button><button type="button" class="mini" id="dmGInfo">ℹ Info</button></div>
    <div class="dm-box" id="dmBox" aria-live="polite"><p class="note" id="dmEmpty">Memuat…</p></div><div id="dmComp" class="dm-comp"></div>`;
  $('#dmBox').onclick = dmBoxClick;
  $('#dmGInfo').onclick = () => dmGrupInfo(id);
  $('#dmGCall').onclick = () => callStart('grup', { p_grup: id });
  const poll = async first => {
    clearTimeout(DM.timer);
    if (DM.mode !== 'grup' || DM.key !== id || !$('#dmDlg').open) return;
    try {
      const r = await rpc('grup_baca', { p_token: tokenNow(), p_grup: id, p_sesudah: DM.last, p_batas: 60, p_info: false });
      if (DM.mode !== 'grup' || DM.key !== id) return;
      if (r.error) { if (first) { const em = $('#dmEmpty'); if (em) em.outerHTML = `<p class="err">${esc(dmErr(r))}</p>`; $('#dmComp').innerHTML = ''; } }
      else {
        const t = $('#dmGTitle'); if (t) t.textContent = r.nama;
        if (r.anggota) { DM.info = r; const s = $('#dmGSub'); if (s) s.textContent = `${r.anggota.length} anggota`; const av = document.querySelector(`#dmMain .dm-head .ava[data-gid="${id}"]`); if (av && GPP[id] && GPP[id].src) av.innerHTML = `<img src="${GPP[id].src}" alt="">`; loadGpps([{ id, pv: r.pv }]); }
        const em = $('#dmEmpty'); if (em) em.remove();
        const pp = dmAppend(r.pesan || [], true);
        dmPps(pp.map(m => ({ uid: m.uid, pv: m.pv })));
        if (first && !(r.pesan || []).length) $('#dmBox').innerHTML = '<p class="note" id="dmEmpty">Belum ada pesan di grup ini. Mulai percakapan di bawah.</p>';
      }
    } catch (e) { /* koneksi putus: coba lagi */ }
    if (DM.mode === 'grup' && DM.key === id && $('#dmDlg').open) DM.timer = setTimeout(() => poll(false), document.hidden ? 8000 : 3500);
  };
  DM.poll = poll;
  dmComposer('', (isi, stiker) => rpc('grup_kirim', { p_token: tokenNow(), p_grup: id, p_isi: isi, p_stiker: stiker || null, p_balas: DM.reply ? DM.reply.id : null }), async (file, prog, caption) => {
    const u = await grupUpload(file, id, prog);
    if (u.error) return u;
    return rpc('grup_kirim_file', { p_token: tokenNow(), p_grup: id, p_url: u.url, p_nama: file.name, p_ukuran: file.size, p_tipe: file.type || '', p_isi: caption || '', p_balas: DM.reply ? DM.reply.id : null });
  });
  poll(true);
}
async function dmGrupInfo(id) {
  const nm = DM.info && DM.info.nama;
  dmStop(); DM.mode = 'grupinfo';
  const main = $('#dmMain'); main.innerHTML = '<div class="dm-pane"><p class="note">Memuat…</p></div>';
  $('#dmX').onclick = () => dmGrup(id, nm);
  let r;
  try { r = await rpc('grup_baca', { p_token: tokenNow(), p_grup: id, p_sesudah: 0, p_batas: 1, p_info: true }); } catch (e) { r = { error: 'x' }; }
  if (r.error) { main.innerHTML = `<div class="dm-pane"><p class="err">${esc(dmErr(r))}</p></div>`; return; }
  const admin = r.peran === 'admin';
  main.innerHTML = `<div class="dm-pane">
    <div class="dm-ginfo">${grupAva(id, r.nama, r.pv)}<h2>${esc(r.nama)}</h2></div>
    ${admin ? '<div class="row dm-ppbtn"><button type="button" class="mini" id="gPpSet">Ganti foto grup</button><button type="button" class="mini" id="gPpDel">Hapus foto</button><input type="file" id="gPpFile" accept="image/*" hidden></div><p class="hint">Foto grup dikompres jadi 1/4 resolusi dan disimpan di Supabase.</p>' : ''}
    <p class="hint">Hari ini: ${r.hari_pesan} / 5.000 pesan · ${r.hari_kata} / 50.000 kata. Pesan terhapus otomatis setelah 7 hari.</p>
    ${admin ? '<div class="row"><button type="button" class="mini" id="gRen">Ganti nama</button></div>' : ''}
    <h3>Anggota (${r.anggota.length})</h3>
    <ul class="dm-ul">${r.anggota.map(a => `<li class="dm-row">${avaHtml(a.uid, a.nama)}<div class="dm-rt"><b>${nameHtml(a.nama, a.role)}</b>${a.peran === 'admin' ? ' <span class="badge">Admin grup</span>' : ''}${a.saya ? ' <small>(kamu)</small>' : ''}</div>${admin && !a.saya ? `<button type="button" class="mini" data-kick="${esc(a.nama)}">Keluarkan</button>` : ''}</li>`).join('')}</ul>
    ${admin ? '<form id="gAdd" class="dm-new"><input id="gAddU" placeholder="Tambah anggota (username / ID)" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="30"><button class="mini">Tambah</button></form><div id="gAddCard"></div>' : ''}
    <p class="err" id="gErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="gLeave">Keluar grup</button>${admin ? '<button type="button" class="btn danger" id="gDel">Hapus grup</button>' : ''}</div></div>`;
  dmPps(r.anggota); loadGpps([{ id, pv: r.pv }]);
  const paintG = (src, pv) => { GPP[id] = { v: pv, src }; document.querySelectorAll(`.ava[data-gid="${id}"]`).forEach(el => { el.innerHTML = src ? `<img src="${src}" alt="">` : `<i>${avaInit(r.nama)}</i>`; }); };
  const call = async (fn, args, okFn) => {
    try { const x = await rpc(fn, Object.assign({ p_token: tokenNow(), p_grup: id }, args)); if (x.error) { $('#gErr').textContent = dmErr(x); return; } okFn ? okFn(x) : dmGrupInfo(id); }
    catch (e) { $('#gErr').textContent = 'Gagal. Coba lagi.'; }
  };
  const toList = () => { DM.tab = 'grup'; dmList(); };
  main.onclick = async e => {
    const k = e.target.closest('button[data-kick]'); if (k && (await konfirm(`Keluarkan @${k.dataset.kick} dari grup?`))) call('grup_keluarkan', { p_username: k.dataset.kick });
  };
  if (admin) {
    $('#gAdd').onsubmit = e => { e.preventDefault(); idKartu($('#gAddCard'), $('#gAddU').value, { aksi: 'Tambah ke grup', ok: u => call('grup_tambah', { p_username: u }) }); };
    $('#gRen').onclick = () => { const n = prompt('Nama grup baru:', r.nama); if (n && n.trim()) call('grup_ganti_nama', { p_nama: n.trim() }); };
    $('#gPpSet').onclick = () => $('#gPpFile').click();
    $('#gPpFile').onchange = async () => {
      const f = $('#gPpFile').files[0]; $('#gPpFile').value = ''; if (!f) return;
      $('#gErr').textContent = '';
      try {
        const d = await grupPpData(f);
        const x = await rpc('grup_pp_set', { p_token: tokenNow(), p_grup: id, p_data: d });
        if (x.error) { $('#gErr').textContent = dmErr(x); return; }
        paintG(d, x.pv);
      } catch (e) { $('#gErr').textContent = e && e.message === 'besar' ? 'Foto terlalu besar setelah dikompres. Pilih gambar lain.' : 'Foto tidak bisa diproses. Pilih gambar lain.'; }
    };
    $('#gPpDel').onclick = async () => {
      if (!(await konfirm('Hapus foto grup?'))) return;
      try { const x = await rpc('grup_pp_set', { p_token: tokenNow(), p_grup: id, p_data: null }); if (x.error) { $('#gErr').textContent = dmErr(x); return; } GPP[id] = { v: x.pv, src: null }; paintG(null, x.pv); } catch (e) { $('#gErr').textContent = 'Gagal menghapus foto.'; }
    };
    $('#gDel').onclick = async () => { if ((await konfirm('Hapus grup ini untuk semua anggota? Tidak bisa dibatalkan.'))) call('grup_hapus', {}, toList); };
  }
  $('#gLeave').onclick = async () => { if ((await konfirm('Keluar dari grup ini?'))) call('grup_keluar', {}, toList); };
}

/* ---------- dipanggil dari tempat lain ---------- */
function dmAdmin(draft) {
  if (isOwner()) return dmOpenFs('chat');
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk chat admin.');
  dmThread('MochiLyn', draft || '');
}
function openDm(username, draft) { dmThread(username, draft); }

/* ---------- pasang ---------- */
$('#dmBtn').onclick = dmOpen;
$('#chatDlg').addEventListener('close', () => { dmBadge(); });
dmBadge();
document.addEventListener('visibilitychange', () => { if (!document.hidden) dmBadge(); });
if (location.hash === '#dm') dmOpenFs();
