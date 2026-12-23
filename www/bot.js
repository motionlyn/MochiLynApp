/* BOT PRIBADI "MochaLyn [bot]" (v32). Butuh bot-setup.sql + bot-v2-setup.sql. Perintah diketik di chat pribadi dengan bot (diawali titik): .menu, .down <link>, .apikey, .botadd (Owner).
   Memakai: rpc, tokenNow, isOwner, dlg, esc, fmtText, $ (app.js), dmLogged + dmTime (dm.js), needLogin (saldo.js). */
'use strict';

const BOT_ERR = {
  sesi_habis: 'Sesi habis. Masuk lagi.', bukan_owner: 'Khusus owner.', key_tidak_valid: 'API key tidak valid (4-300 karakter, tanpa spasi; key bawaan 8-200 huruf/angka/. _ : -).',
  param_tidak_valid: 'Nama parameter tidak valid (huruf/angka/_ maks 20).', nama_tidak_valid: 'Nama perintah 1-20 karakter huruf kecil/angka.',
  nama_dicadangkan: 'Nama itu dipakai perintah bawaan (menu, down, info, profil, botadd, apikey).', jenis_tidak_valid: 'Jenis tidak valid.', balasan_kosong: 'Isi balasan teks.',
  url_tidak_valid: 'Alamat API harus diawali https://, tanpa spasi, dan alamat server tidak boleh memuat {…}.', url_tidak_diizinkan: 'Alamat API ke jaringan lokal tidak diizinkan.',
  metode_tidak_valid: 'Metode harus GET atau POST.', keluaran_tidak_valid: 'Jenis keluaran tidak valid.', angka_tidak_valid: 'Role / jeda (0-600) / kuota (0-1000) tidak valid.',
  terlalu_panjang: 'Ada isian yang terlalu panjang.', api_tidak_ada: 'API key yang dipilih tidak ada.', header_tidak_valid: 'Header harus berbentuk "Nama: nilai", satu per baris.',
  tidak_ada_lain: 'Tidak ada key lain yang tersedia saat ini.', daftar_tidak_valid: 'Daftar key tidak valid (maks 100 baris sekali tambah).', terlalu_banyak: 'Maksimal 300 key per API.',
  api_nama_tidak_valid: 'Nama API 1-20 karakter huruf kecil/angka.', foto_tidak_valid: 'Foto tidak valid / terlalu besar.', sampul_tidak_valid: 'Sampul tidak valid / terlalu besar.'
};
const BOT_PF_LBL = { nama: 'Nama', handle: 'Username', emoji: 'Emoji', status: 'Status', kategori: 'Kategori', bio: 'Bio', sapaan: 'Sapaan', balasan: 'Balasan umum', pembuat: 'Pembuat', versi: 'Versi', situs: 'Situs', kontak: 'Kontak', lokasi: 'Lokasi', tautan: 'Tautan', ring: 'Warna', efek: 'Efek' };
const botErr = r => { const e = String((r && r.error) || ''); return e.startsWith('tidak_valid_') ? `Isian "${BOT_PF_LBL[e.slice(12)] || e.slice(12)}" tidak valid.` : (BOT_ERR[e] || 'Gagal. Pastikan bot-v3-setup.sql sudah dijalankan.'); };
let BOT_INFO = null;
/* pesan galat yang jelas dari balasan server */
function botEx(x) {
  const t = String((x && x.message) || x || ''); let j = null; try { j = JSON.parse(t); } catch (e) { /* bukan JSON */ }
  if (/PGRST202|Could not find the function|schema cache/i.test(t)) return 'Fungsi belum ada di database: jalankan bot-v3-setup.sql (dan bot-v4-setup.sql), lalu coba lagi.';
  if (/JWT|expired|PGRST30|"code":"401"|401/i.test(t)) return 'Sesi owner habis. Keluar lalu login owner lagi.';
  const m = j ? [j.message, j.details, j.hint].filter(Boolean).join(' — ') : t;
  return ('Gagal: ' + m).slice(0, 220);
}

async function botLoad() { const r = await rpc('bot_info', { p_token: tokenNow() }); if (r.error) throw new Error(r.error); BOT_INFO = r; return r; }

/* ---------- profil bot (bisa diubah Owner) ---------- */
const BOT_PF0 = { nama: 'MochaLyn [bot]', handle: 'mochalyn', emoji: '🤖', status: 'Online', kategori: 'Bot asisten', bio: '', sapaan: '', balasan: '', pembuat: '', versi: '', situs: '', kontak: '', lokasi: '', tautan: [], centang: true, ring: '', efek: '', foto: '', sampul: '', foto_v: -1, stat: null, dibuat: '' };
let BOT_PF = null;
const botP = () => BOT_PF || BOT_PF0;
const botName = () => botP().nama || BOT_PF0.nama;
async function botPf() {
  try {
    const r = await rpc('bot_profil', { p_v: BOT_PF ? BOT_PF.foto_v : -1 });
    if (!r || r.error || typeof r.nama !== 'string') throw new Error('pf');
    if (BOT_PF && r.foto_v === BOT_PF.foto_v) { r.foto = BOT_PF.foto; r.sampul = BOT_PF.sampul; }
    BOT_PF = Object.assign({}, BOT_PF0, r, { foto: r.foto || '', sampul: r.sampul || '' });
  } catch (e) { if (!BOT_PF) BOT_PF = Object.assign({}, BOT_PF0); }
  return BOT_PF;
}
/* bulatan foto bot: foto/GIF atau emoji, + warna ring */
function botAva(cls, p) {
  p = p || botP();
  const s = document.createElement('span'); s.className = 'ava bot ' + (cls || '');
  if (p.foto) { const i = new Image(); i.alt = ''; i.src = p.foto; s.appendChild(i); } else s.textContent = p.emoji || '🤖';
  if (typeof ringApply === 'function') ringApply(s, p.ring || '');
  return s;
}
function botHdPaint() {
  const h = $('#botHd'); if (!h) return; const p = botP();
  h.replaceChildren(botAva(''));
  const w = document.createElement('span'); w.className = 'bot-hd-t';
  w.innerHTML = `<strong>${esc(p.nama)}${p.centang ? ' <i class="bot-ck" title="Terverifikasi">✔</i>' : ''}</strong><small><i class="bp-dot"></i>${esc(p.status || 'Online')}</small>`;
  h.appendChild(w);
}
const botHello = () => botP().sapaan || `Halo! Aku ${botName()}, bot pribadimu: percakapan ini hanya terlihat olehmu, bukan di Chat Global. Ketik .menu untuk melihat perintah.`;

/* ---------- chat pribadi dengan MochaLyn [bot] (layar penuh; tidak muncul di Chat Global) ---------- */
let BOT_LAST = 0, BOT_BUSY = false;
const BOT_IMG = /\.(jpe?g|png|gif|webp|avif)([?#]|$)/i, BOT_VID = /\.(mp4|webm|mov|m4v)([?#]|$)/i, BOT_AUD = /\.(mp3|m4a|ogg|wav|opus|aac)([?#]|$)/i;
/* pisahkan teks dan media: baris "[gambar|video|audio] https://…" atau tautan berakhiran .jpg/.mp4/.mp3 tampil langsung */
function botBody(isi) {
  const txt = [], med = [];
  String(isi).split('\n').forEach(l => {
    const m = l.trim().match(/^(?:\[(gambar|video|audio)\]\s*)?(https?:\/\/\S+)$/i); let k = '';
    if (m) k = m[1] ? m[1].toLowerCase() : BOT_IMG.test(m[2]) ? 'gambar' : BOT_VID.test(m[2]) ? 'video' : BOT_AUD.test(m[2]) ? 'audio' : '';
    if (k) med.push([k, m[2]]); else txt.push(l.replace(/^\[(gambar|video|audio)\]\s*/i, ''));
  });
  const md = med.map(([k, u]) => { u = esc(u); const kk = k === 'gambar' ? 'img' : k;
    const btn = `<span class="bot-act"><button type="button" class="mini bot-dlb" data-k="${kk}" data-u="${u}">⬇ Unduh ${k === 'gambar' ? 'foto' : k}</button><a class="bot-dl" href="${u}" target="_blank" rel="noopener noreferrer">Buka ↗</a></span>`;
    return k === 'gambar' ? `<a href="${u}" target="_blank" rel="noopener noreferrer"><img class="bot-md" src="${u}" alt="gambar" loading="lazy" referrerpolicy="no-referrer"></a>${btn}`
    : k === 'video' ? `<video class="bot-md" src="${u}" controls preload="metadata" playsinline></video>${btn}`
    : `<audio class="bot-md" src="${u}" controls preload="none"></audio>${btn}`; }).join('');
  const t = txt.join('\n').trim();
  return { t: t ? fmtText(t) : '', md: md ? `<div class="bot-mdw">${md}</div>` : '' };
}
const botBubble = m => { const b = m.bot ? botBody(m.isi) : { t: fmtText(m.isi), md: '' };
  return `<div class="dm-m ${m.bot ? 'theirs' : 'mine'}">${m.bot ? `<b class="dm-sn">${esc(botName())}</b>` : ''}${b.t ? `<p>${b.t}</p>` : ''}${b.md}<small>${esc(dmTime(m.waktu))}</small></div>`; };
function botChatOpen() {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk memakai bot.');
  const d = dlg('botDlg', `<div class="dm-top"><button type="button" class="chat-x" id="botX" aria-label="Tutup">←</button><button type="button" class="bot-hd" id="botHd" aria-label="Profil bot"></button>
    <span class="bot-tools"><button type="button" class="mini" id="botKeyB" title="Ganti API Key" aria-label="Ganti API Key">🔑</button>${isOwner() ? '<button type="button" class="mini" id="botAddB" title="Kelola perintah, API & profil" aria-label="Kelola bot">🛠</button>' : ''}<button type="button" class="mini" id="botClr" title="Hapus riwayat" aria-label="Hapus riwayat">🗑</button></span></div>
    <div class="dm-main"><div class="dm-box" id="botBox" aria-live="polite"></div>
    <div class="dm-comp"><div class="bot-chips"><button type="button" class="mini" data-c=".menu">.menu</button><button type="button" class="mini" data-c=".down ">.down</button><button type="button" class="mini" id="botImgB" title="Kirim gambar ke perintah (mis. .removebg)">🖼 Gambar</button><button type="button" class="mini" id="botRetry" hidden></button></div>
      <p class="err" id="botErr" role="alert"></p>
      <form id="botForm" class="dm-form"><textarea id="botTxt" rows="1" maxlength="400" placeholder="Ketik perintah, mis. .menu" aria-label="Perintah"></textarea><button class="btn" id="botSend">Kirim</button></form></div></div>`, 'dm');
  $('#botX').onclick = () => d.close();
  $('#botKeyB').onclick = botKey;
  $('#botHd').onclick = botProfil; botHdPaint();
  $('#botBox').onclick = e => { const x = e.target.closest('.bot-dlb'); if (x && typeof scrapeUnduh === 'function') scrapeUnduh(x, x.dataset.k, x.dataset.u, {}); };
  $('#botImgB').onclick = botGambar; botRetryPaint();
  const ab = $('#botAddB'); if (ab) ab.onclick = () => botAdd();
  $('#botClr').onclick = async () => { if (!(await konfirm('Hapus semua riwayat chat dengan bot?'))) return; try { await rpc('bot_hapus_chat', { p_token: tokenNow() }); } catch (e) { /* abaikan */ } BOT_LAST = 0; $('#botBox').innerHTML = ''; botHist(); };
  d.querySelector('.bot-chips').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) { const t = $('#botTxt'); t.value = b.dataset.c; t.focus(); if (!b.dataset.c.endsWith(' ')) $('#botForm').requestSubmit(); } };
  const t = $('#botTxt');
  t.addEventListener('input', () => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; });
  t.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !/Mobi|Android/i.test(navigator.userAgent)) { e.preventDefault(); $('#botForm').requestSubmit(); } });
  $('#botForm').onsubmit = e => { e.preventDefault(); const v = t.value.trim(); if (v) { t.value = ''; t.style.height = ''; botSend(v); } };
  BOT_LAST = 0; botHist(true); t.focus();
  botPf().then(() => { botHdPaint(); const h = $('#botHello'); if (h) h.textContent = botHello(); });
}
async function botHist(first) {
  const box = $('#botBox'); if (!box) return;
  try {
    const r = await rpc('bot_riwayat', { p_token: tokenNow(), p_sesudah: BOT_LAST, p_batas: 80 });
    if (r.error) throw new Error(r.error);
    const a = r.pesan || [];
    if (first && !a.length) box.innerHTML = `<div class="dm-m theirs"><b class="dm-sn">${esc(botName())}</b><p id="botHello">${esc(botHello())}</p></div>`;
    a.forEach(m => { if (m.id > BOT_LAST) { BOT_LAST = m.id; box.insertAdjacentHTML('beforeend', botBubble(m)); } });
    box.scrollTop = box.scrollHeight;
  } catch (e) { if (first) box.innerHTML = '<p class="err">Gagal memuat. Pastikan bot-v2-setup.sql sudah dijalankan.</p>'; }
}
async function botSend(isi) {
  if (BOT_BUSY) return;
  if (/^\.botadd\s*$/i.test(isi) && isOwner()) { botAdd(); return; }
  if (/^\.apikey\s*$/i.test(isi)) { botKey(); return; }
  const box = $('#botBox'), err = $('#botErr'); err.textContent = '';
  BOT_BUSY = true; $('#botSend').disabled = true;
  box.insertAdjacentHTML('beforeend', `<div class="dm-m mine"><p>${fmtText(isi)}</p></div>`);
  if (isi[0] === '.') box.insertAdjacentHTML('beforeend', `<div class="dm-m theirs bot-typing"><b class="dm-sn">${esc(botName())}</b><p>sedang memproses <span class="lu-think"><i></i><i></i><i></i></span></p></div>`);
  box.scrollTop = box.scrollHeight;
  try {
    const r = await rpc('bot_kirim', { p_token: tokenNow(), p_isi: isi });
    if (r.error) err.textContent = r.error === 'sesi_habis' ? 'Sesi habis. Masuk lagi.' : r.error === 'pesan_tidak_valid' ? 'Pesan kosong atau terlalu panjang.' : 'Gagal. Pastikan bot-v2-setup.sql sudah dijalankan.';
  } catch (e) { err.textContent = 'Gagal mengirim. Coba lagi.'; }
  const bx = $('#botBox'); if (bx) { bx.innerHTML = ''; BOT_LAST = 0; await botHist(); }
  BOT_BUSY = false; const sb = $('#botSend'); if (sb) sb.disabled = false;
}
const botTopBtn = $('#botTop'); if (botTopBtn) { botTopBtn.hidden = !useDb; botTopBtn.onclick = botChatOpen; }

/* ganti API key: owner = key utama bot ("API key asli"), member = key milik sendiri */
async function botKey() {
  let r = BOT_INFO; try { r = await botLoad(); } catch (e) { if (!r) return kabar('Gagal memuat info bot. Pastikan bot-setup.sql sudah dijalankan.'); }
  if (r.owner) return botKunci('');   // owner: banyak key (isi tidak ditampilkan)
  const d = dlg('botKeyDlg', `<form id="bkForm"><h2>🔑 ${r.owner ? 'API key utama bot' : 'API key milikmu'}</h2>
    <p class="hint">${r.owner ? 'Key ini dipakai semua member yang belum memasang key sendiri. Disimpan di database dan tidak pernah ditampilkan ke member.' : 'Pasang API key dongtube milikmu supaya .down tanpa kuota harian. Disimpan di database dan tidak ditampilkan kembali. Kosongkan lalu simpan untuk menghapus dan kembali memakai key owner.'}</p>
    <label class="fld">API key<input id="bkKey" type="password" autocomplete="off" spellcheck="false" placeholder="${r.punya_kunci ? '••••' + esc(r.akhir) + ' (isi untuk mengganti)' : 'Tempel API key'}"></label>
    <label class="chk"><input type="checkbox" id="bkShow"> Tampilkan</label>
    ${r.owner ? `<label class="fld">Nama parameter link di API (default url)<input id="bkParam" autocomplete="off" spellcheck="false" maxlength="20" value="${esc(r.param || 'url')}"></label>` : ''}
    <p class="err" id="bkErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="bkX">Batal</button>${r.punya_kunci ? '<button type="button" class="btn ghost" id="bkDel">Hapus key</button>' : ''}<button class="btn">Simpan</button></div></form>`, 'pay');
  $('#bkX').onclick = () => d.close();
  $('#bkShow').onchange = e => { $('#bkKey').type = e.target.checked ? 'text' : 'password'; };
  const save = async key => {
    try {
      const x = await rpc('bot_kunci_set', { p_token: tokenNow(), p_key: key, p_param: r.owner ? $('#bkParam').value.trim() : null });
      if (x.error) { $('#bkErr').textContent = botErr(x); return; }
      d.close(); BOT_INFO = null;
    } catch (e) { $('#bkErr').textContent = 'Gagal menyimpan. Coba lagi.'; }
  };
  $('#bkForm').onsubmit = e => { e.preventDefault(); const k = $('#bkKey').value.trim(); if (!k && !r.owner) return $('#bkErr').textContent = 'Isi API key, atau tekan Hapus key.'; save(k); };
  const del = $('#bkDel'); if (del) del.onclick = async () => { if ((await konfirm('Hapus API key ini?'))) save(''); };
}


/* ---------- kartu profil bot (semua orang boleh lihat) ---------- */
async function botProfil() {
  const d = dlg('botPfDlg', '<div class="bp"><p class="hint" style="padding:18px">Memuat…</p></div>', 'pay bp-dlg');
  let info = BOT_INFO;
  const draw = () => {
    const p = botP(), st = p.stat || {}, row = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
    const rows = row('Kategori', esc(p.kategori)) + row('Pembuat', esc(p.pembuat)) + row('Versi', esc(p.versi)) + row('Lokasi', esc(p.lokasi)) + row('Kontak', esc(p.kontak))
      + (p.situs ? row('Situs', `<a href="${esc(p.situs)}" target="_blank" rel="noopener noreferrer">${esc(p.situs.replace(/^https:\/\//, ''))}</a>`) : '')
      + (p.dibuat ? row('Aktif sejak', esc(new Date(p.dibuat).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }))) : '');
    const links = (p.tautan || []).map(t => `<a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">${esc(t.label)}</a>`).join('');
    const cmds = [['menu', '', 'tampilkan semua perintah'], ['info', '', 'profil bot'], ['down', '<link video>', 'unduh video TikTok / IG / YouTube dll']]
      .concat(((info && info.perintah) || []).filter(c => c.aktif !== false).map(c => [c.nama, c.argumen || '', c.keterangan || '']))
      .map(c => `<li><button type="button" class="bp-cmd" data-c=".${esc(c[0])} ">.${esc(c[0])} ${esc(c[1])}${c[2] ? `<small>${esc(c[2])}</small>` : ''}</button></li>`).join('');
    d.innerHTML = `<div class="bp"><button type="button" class="chat-x bp-x" id="bpX" aria-label="Tutup">✕</button>
      <div class="bp-hero fx-host" id="bpHero"><div class="bp-cover">${p.sampul ? `<img src="${p.sampul}" alt="">` : ''}</div>
        <div class="bp-id"><span id="bpAva"></span><h2>${esc(p.nama)}${p.centang ? ' <i class="bot-ck" title="Terverifikasi">✔</i>' : ''}</h2>
          <p class="bp-h">@${esc(p.handle)} · Bot</p><p class="bp-st"><i class="bp-dot"></i>${esc(p.status || 'Online')}</p></div></div>
      <div class="bp-body">${p.bio ? `<p class="bp-bio">${fmtText(p.bio)}</p>` : ''}
        <div class="bp-stats"><div><b>${st.perintah != null ? st.perintah : '–'}</b><small>Perintah</small></div><div><b>${st.dipakai != null ? st.dipakai : '–'}</b><small>Dipakai</small></div><div><b>${st.pengguna != null ? st.pengguna : '–'}</b><small>Pengguna</small></div></div>
        ${rows ? `<dl class="bp-info">${rows}</dl>` : ''}${links ? `<div class="bp-links">${links}</div>` : ''}
        <h3>Perintah</h3><ul class="bp-cmds" id="bpCmds">${cmds}</ul>
        <div class="row">${isOwner() ? '<button type="button" class="btn ghost" id="bpEdit">✏ Edit profil</button>' : ''}<button type="button" class="btn" id="bpOk">Mulai chat</button></div></div></div>`;
    $('#bpAva').replaceWith(botAva('big'));
    if (typeof efekDraw === 'function') efekDraw($('#bpHero'), p.efek || '');
    $('#bpX').onclick = $('#bpOk').onclick = () => d.close();
    const ed = $('#bpEdit'); if (ed) ed.onclick = botPfEdit;
    $('#bpCmds').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; d.close(); const t = $('#botTxt'); if (t) { t.value = b.dataset.c; t.focus(); } };
  };
  draw();
  await botPf(); botHdPaint(); draw();
  if (!info) { try { info = await botLoad(); draw(); } catch (e) { /* abaikan */ } }
}

/* ---------- edit profil bot (Owner) ---------- */
function botCover(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const W = 720, H = 270, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      const r = Math.max(W / img.width, H / img.height), w = img.width * r, h = img.height * r;
      x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('baca')); };
    img.src = u;
  });
}
function botPfEdit() {
  if (!isOwner()) return;
  const p = botP(), GMAX = 1.2 * 1024 * 1024;
  const FXL = [['', 'Tanpa'], ['star', '✦ Bintang'], ['love', '❤ Love'], ['snow', '❄ Salju'], ['rain', 'Hujan'], ['sakura', '🌸 Sakura'], ['bubble', 'Gelembung'], ['confetti', 'Confetti'], ['firefly', 'Kunang-kunang']];
  const tt = p.tautan || [];
  const ti = i => `<div class="pe-lnk"><input id="peL${i}" maxlength="20" placeholder="Nama tautan" value="${esc((tt[i] || {}).label || '')}" aria-label="Nama tautan ${i + 1}"><input id="peU${i}" maxlength="200" placeholder="https://…" value="${esc((tt[i] || {}).url || '')}" aria-label="Alamat tautan ${i + 1}" autocomplete="off" spellcheck="false"></div>`;
  const fl = (id, lab, v, mx, ph) => `<label class="fld">${lab}<input id="${id}" maxlength="${mx}" value="${esc(v)}" autocomplete="off"${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`;
  const d = dlg('botPeDlg', `<form id="peForm"><h2>✏ Profil bot</h2>
    <div class="pe-prev fx-host" id="pePrev"><div class="bp-cover" id="peCov"></div><div class="bp-id"><span id="peAva"></span></div></div>
    <div class="row"><label class="btn ghost pe-file">Ganti foto / GIF<input type="file" id="peFotoF" accept="image/*" hidden></label><button type="button" class="btn ghost" id="peFotoDel">Hapus foto</button></div>
    <div class="row"><label class="btn ghost pe-file">Ganti sampul<input type="file" id="peCovF" accept="image/*" hidden></label><button type="button" class="btn ghost" id="peCovDel">Hapus sampul</button></div>
    <p class="hint">Foto boleh GIF (otomatis dikompres sampai 1,2 MB). Sampul dikecilkan otomatis.</p>
    <div class="pe-g">${fl('peNama', 'Nama', p.nama, 30)}${fl('peHandle', 'Username (@)', p.handle, 20)}</div>
    <div class="pe-g">${fl('peEmoji', 'Emoji cadangan', p.emoji, 8)}${fl('peStatus', 'Status', p.status, 60, 'Online')}</div>
    ${fl('peKat', 'Kategori', p.kategori, 40)}
    <label class="fld">Bio<textarea id="peBio" rows="3" maxlength="300">${esc(p.bio)}</textarea></label>
    <label class="fld">Pesan sapaan (pesan pertama di chat)<textarea id="peSapa" rows="2" maxlength="300">${esc(p.sapaan)}</textarea></label>
    <label class="fld">Balasan umum (kalau pesan tanpa titik; boleh {user})<textarea id="peBals" rows="2" maxlength="300">${esc(p.balasan)}</textarea></label>
    <div class="pe-g">${fl('pePembuat', 'Pembuat', p.pembuat, 40)}${fl('peVersi', 'Versi', p.versi, 12)}</div>
    ${fl('peSitus', 'Situs (https://…)', p.situs, 200)}
    <div class="pe-g">${fl('peKontak', 'Kontak', p.kontak, 60)}${fl('peLokasi', 'Lokasi', p.lokasi, 40)}</div>
    <b>Tautan (maks 4)</b>${[0, 1, 2, 3].map(ti).join('')}
    <label class="chk"><input type="checkbox" id="peCk"${p.centang ? ' checked' : ''}> Centang terverifikasi ✔</label>
    <div class="ring-ed"><b>Warna bulatan foto</b>
      <div class="role-chips" id="rgSw">${(window.RING_PALET || []).map(c => `<button type="button" class="rg-sw" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div>
      <div class="role-chips" id="rgMode"><button type="button" class="role-chip" data-m="s">Solid</button><button type="button" class="role-chip" data-m="g">Gradasi</button><button type="button" class="role-chip" data-m="a">Berputar</button><button type="button" class="role-chip" data-m="r">Pelangi</button></div>
      <div class="rg-cols"><input type="color" id="rgC0" aria-label="Warna 1"><input type="color" id="rgC1" aria-label="Warna 2"><input type="color" id="rgC2" aria-label="Warna 3"><label class="chk"><input type="checkbox" id="rgThree"> Warna ke-3</label></div>
      <div class="row"><button type="button" class="btn ghost" id="rgOff">Tanpa warna</button></div></div>
    <div class="ring-ed"><b>Efek profil</b><div class="role-chips" id="peFx">${FXL.map(f => `<button type="button" class="role-chip" data-e="${f[0]}">${f[1]}</button>`).join('')}</div></div>
    <p class="err" id="peErr" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="peX">Batal</button><button class="btn">Simpan profil</button></div></form>`, 'pay');
  const err = t => { $('#peErr').textContent = t; };
  const st = { foto: undefined, sampul: undefined };
  let FX = p.efek || '';
  const RG = { on: !!p.ring, m: 's', c: ['#ff4fa3', '#7c4dff', '#00b8d9'], three: false };
  if (p.ring) { RG.m = p.ring[0]; if (p.ring !== 'r') { const cs = p.ring.slice(2).split(','); cs.forEach((c, i) => { RG.c[i] = c; }); RG.three = cs.length > 2; } }
  const rgStr = () => !RG.on ? '' : RG.m === 'r' ? 'r' : RG.m === 's' ? 's:' + RG.c[0] : RG.m + ':' + RG.c.slice(0, RG.three ? 3 : 2).join(',');
  const prev = () => {
    const foto = st.foto !== undefined ? st.foto : p.foto, cov = st.sampul !== undefined ? st.sampul : p.sampul;
    $('#peAva').replaceChildren(botAva('big', { foto, emoji: ($('#peEmoji').value || '').trim() || '🤖', ring: rgStr() }));
    $('#peCov').innerHTML = cov ? `<img src="${cov}" alt="">` : '';
    if (typeof efekDraw === 'function') efekDraw($('#pePrev'), FX);
  };
  const rgPaint = () => {
    d.querySelectorAll('#rgSw .rg-sw').forEach(b => b.classList.toggle('on', RG.on && RG.m === 's' && b.dataset.c === RG.c[0]));
    d.querySelectorAll('#rgMode [data-m]').forEach(b => b.classList.toggle('on', RG.on && b.dataset.m === RG.m));
    ['0', '1', '2'].forEach(i => { $('#rgC' + i).value = RG.c[+i]; });
    $('#rgC0').hidden = RG.m === 'r'; $('#rgC1').hidden = RG.m === 's' || RG.m === 'r'; $('#rgC2').hidden = !RG.three || RG.m === 's' || RG.m === 'r';
    $('#rgThree').parentNode.hidden = RG.m === 's' || RG.m === 'r'; $('#rgThree').checked = RG.three;
    d.querySelectorAll('#peFx [data-e]').forEach(b => b.classList.toggle('on', b.dataset.e === FX));
    prev();
  };
  $('#rgSw').onclick = e => { const b = e.target.closest('.rg-sw'); if (!b) return; RG.on = true; RG.m = 's'; RG.c[0] = b.dataset.c; rgPaint(); };
  $('#rgMode').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; RG.on = true; RG.m = b.dataset.m; rgPaint(); };
  ['0', '1', '2'].forEach(i => { $('#rgC' + i).oninput = ev => { RG.on = true; RG.c[+i] = ev.target.value; prev(); }; });
  $('#rgThree').onchange = ev => { RG.three = ev.target.checked; rgPaint(); };
  $('#rgOff').onclick = () => { RG.on = false; rgPaint(); };
  $('#peFx').onclick = e => { const b = e.target.closest('[data-e]'); if (!b) return; FX = b.dataset.e; rgPaint(); };
  $('#peEmoji').oninput = prev;
  $('#peX').onclick = () => d.close();
  $('#peFotoDel').onclick = () => { st.foto = ''; prev(); };
  $('#peCovDel').onclick = () => { st.sampul = ''; prev(); };
  $('#peFotoF').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; err('');
    try {
      let data;
      if (f.type === 'image/gif') data = f.size <= GMAX ? await readDataUrl(f) : await gifShrink(f, GMAX, t => err(t));
      else if (f.type === 'image/webp' && f.size <= GMAX) data = await readDataUrl(f);
      else data = await compressImg(f, 256, 0.86);
      if (data.length > 1700000) throw new Error('besar');
      st.foto = data; err(''); prev();
    } catch (x) {
      const m = String(x.message);
      err(m === 'besar' ? 'Foto terlalu besar.' : m === 'gif_dukung' ? 'Browser ini belum bisa mengompres GIF. Pakai GIF ≤ 1,2 MB.' : m === 'gif_besar' ? 'GIF tidak bisa dikecilkan sampai 1,2 MB. Pakai GIF yang lebih pendek.' : 'Gambar tidak bisa dibaca.');
    }
  };
  $('#peCovF').onchange = async e => { const f = e.target.files[0]; if (!f) return; err(''); try { st.sampul = await botCover(f); prev(); } catch (x) { err('Gambar tidak bisa dibaca.'); } };
  $('#peForm').onsubmit = async e => {
    e.preventDefault(); err('');
    const v = id => $('#' + id).value;
    const body = { nama: v('peNama'), handle: v('peHandle'), emoji: v('peEmoji'), status: v('peStatus'), kategori: v('peKat'), bio: v('peBio'), sapaan: v('peSapa'), balasan: v('peBals'),
      pembuat: v('pePembuat'), versi: v('peVersi'), situs: v('peSitus'), kontak: v('peKontak'), lokasi: v('peLokasi'), centang: $('#peCk').checked, ring: rgStr(), efek: FX,
      tautan: [0, 1, 2, 3].map(i => ({ label: v('peL' + i), url: v('peU' + i) })) };
    if (st.foto !== undefined) body.foto = st.foto;
    if (st.sampul !== undefined) body.sampul = st.sampul;
    try {
      const r = await rpc('bot_owner_profil_simpan', { p_data: body });
      if (r.error) { err(botErr(r)); return; }
      await botPf(); botHdPaint(); d.close(); kabar('Profil bot tersimpan ✓');
      const pd = document.getElementById('botPfDlg'); if (pd && pd.open) botProfil();
    } catch (x) { err(botEx(x)); }
  };
  rgPaint();
}

/* ---------- kelola perintah + API (Owner; juga lewat .botadd) ---------- */
async function botAdd(tab) {
  if (!isOwner()) return;
  let r; try { r = await botLoad(); } catch (e) { return kabar('Gagal memuat. Login owner lagi dan pastikan bot-v3-setup.sql sudah dijalankan.'); }
  const S = { tab: tab === 'api' ? 'api' : 'cmd', edit: null };
  let KC = {}; const loadKc = async () => { try { const x = await rpc('bot_owner_kunci_ringkas', {}); KC = (x && x.ringkas) || {}; } catch (e) { KC = {}; } }; await loadKc();
  const kcTxt = n => KC[n] ? `${KC[n].n} key · sisa ${KC[n].sisa} hari ini` : 'belum ada key';
  let UNG = new Set(); try { const u = await rpc('bot_unggah_daftar', { p_token: tokenNow() }); UNG = new Set(((u && u.perintah) || []).map(x => x.nama)); } catch (e) { /* bot-v4-setup.sql belum dijalankan */ }
  const RANKS = ['Member', 'Pro', 'Editor', 'Admin', 'SubOwner', 'Owner'];
  const d = dlg('botAddDlg', '<div id="baRoot"></div>', 'pay');
  const root = d.querySelector('#baRoot'), q = s => root.querySelector(s);
  const err = t => { const e = q('#baErr'); if (e) e.textContent = t; };
  const tabs = () => `<h2>🛠 Kelola bot</h2><div class="role-chips"><button type="button" class="role-chip${S.tab === 'cmd' ? ' on' : ''}" data-t="cmd">Perintah</button><button type="button" class="role-chip${S.tab === 'api' ? ' on' : ''}" data-t="api">API</button><button type="button" class="role-chip" data-t="pf">Profil</button></div>`;
  const listCmd = () => `${tabs()}<ul class="bot-list">${r.perintah.length ? r.perintah.map(p => `<li><b>.${esc(p.nama)}</b> <small>${esc(p.jenis)}${p.jenis === 'api' ? ' ' + esc(p.metode || 'GET') : ''}${p.aktif === false ? ' · nonaktif' : ''}${p.min_rank > 0 ? ' · ' + RANKS[p.min_rank] + '+' : ''}${UNG.has(p.nama) ? ' · 🖼' : ''} · ${esc(p.keterangan || '')}</small>
      <button type="button" class="mini" data-a="coba" data-n="${esc(p.nama)}">Coba</button><button type="button" class="mini" data-a="ubah" data-n="${esc(p.nama)}">Ubah</button><button type="button" class="mini" data-a="hapus" data-n="${esc(p.nama)}">Hapus</button></li>`).join('') : '<li class="note">Belum ada perintah tambahan.</li>'}</ul>
    <p class="err" id="baErr" role="alert"></p><div class="row"><button type="button" class="btn ghost" data-a="tutup">Tutup</button><button type="button" class="btn" data-a="baru">+ Perintah baru</button></div>`;
  const opt = (v, l, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(l)}</option>`;
  const formCmd = () => {
    const c = S.edit, api = c.jenis === 'api';
    return `${tabs()}<form id="baForm"><h3>${c.nama ? 'Ubah .' + esc(c.nama) : 'Perintah baru'}</h3>
      <label class="fld">Nama perintah (tanpa titik)<input id="cNama" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(c.nama || '')}" required></label>
      <label class="fld">Keterangan (tampil di .menu)<input id="cKet" maxlength="100" autocomplete="off" value="${esc(c.keterangan || '')}"></label>
      <label class="fld">Petunjuk argumen (mis. &lt;link&gt; atau &lt;judul&gt;)<input id="cArg" maxlength="40" autocomplete="off" value="${esc(c.argumen || '')}"></label>
      <div class="g-row"><label class="chk"><input type="radio" name="cJenis" value="teks"${api ? '' : ' checked'}> Balasan teks</label><label class="chk"><input type="radio" name="cJenis" value="api"${api ? ' checked' : ''}> Panggil API</label></div>
      <div id="cTeks"${api ? ' hidden' : ''}><label class="fld">Balasan (boleh {user} dan {arg})<textarea id="cBalas" rows="3" maxlength="450">${esc(c.balasan || '')}</textarea></label></div>
      <div id="cApi"${api ? '' : ' hidden'}>
        <div class="pe-g"><label class="fld">Metode<select id="cMet">${opt('GET', 'GET', c.metode || 'GET')}${opt('POST', 'POST (JSON)', c.metode || 'GET')}</select></label>
          <label class="fld">API key dari<select id="cApiN">${opt('', 'Bawaan (dongtube)', c.api_nama || '')}${(r.api || []).map(a => opt(a.nama, a.nama, c.api_nama || '')).join('')}</select></label></div>
        <label class="fld">Alamat API (https://… boleh {arg} {apikey} {user})<input id="cUrl" maxlength="500" autocomplete="off" spellcheck="false" placeholder="https://contoh.com/api?q={arg}&key={apikey}" value="${esc(c.url || '')}"></label>
        <label class="fld">Header (satu per baris, mis. Authorization: Bearer {apikey})<textarea id="cHdr" rows="2" maxlength="400" spellcheck="false">${esc(c.header || '')}</textarea></label>
        <label class="fld" id="cBdyW"${(c.metode || 'GET') === 'POST' ? '' : ' hidden'}>Badan JSON (POST), mis. {"q":"{arg}"}<textarea id="cBdy" rows="3" maxlength="600" spellcheck="false">${esc(c.badan || '')}</textarea></label>
        <label class="fld">Templat balasan (mis. 🎵 {data.title}\\n{data.url}) — kosong = pakai jalur / otomatis<textarea id="cTpl" rows="2" maxlength="450" spellcheck="false">${esc(c.templat || '')}</textarea></label>
        <label class="fld">Jalur JSON yang ditampilkan (opsional, mis. data.title)<input id="cJalur" maxlength="100" autocomplete="off" spellcheck="false" value="${esc(c.jalur || '')}"></label>
        <label class="chk"><input type="checkbox" id="cUng"${c.unggah ? ' checked' : ''}> Terima gambar (tombol 🖼 di chat: gambar diunggah ke CDN Reels, link-nya otomatis jadi {arg})</label>
        <label class="fld">Jenis keluaran<select id="cOut">${opt('auto', 'Otomatis (gambar/video/audio dikenali dari tautan)', c.keluaran || 'auto')}${opt('teks', 'Teks saja', c.keluaran || 'auto')}${opt('gambar', 'Tautan = gambar', c.keluaran || 'auto')}${opt('video', 'Tautan = video', c.keluaran || 'auto')}${opt('audio', 'Tautan = audio', c.keluaran || 'auto')}</select></label>
      </div>
      <div class="pe-g"><label class="fld">Minimal role<select id="cRank">${RANKS.map((n, i) => opt(i, n, c.min_rank || 0)).join('')}</select></label>
        <label class="fld">Jeda (detik)<input id="cJeda" type="number" min="0" max="600" value="${c.jeda != null ? c.jeda : 5}"></label></div>
      <label class="fld">Kuota harian Member/Pro (0 = tanpa batas; Editor ke atas selalu bebas)<input id="cKuota" type="number" min="0" max="1000" value="${c.kuota || 0}"></label>
      <label class="chk"><input type="checkbox" id="cAktif"${c.aktif === false ? '' : ' checked'}> Aktif</label>
      <p class="err" id="baErr" role="alert"></p><div class="row"><button type="button" class="btn ghost" data-a="batal">Batal</button><button class="btn">Simpan</button></div></form>`;
  };
  const listApi = () => `${tabs()}<ul class="bot-list"><li><b>Bawaan (dongtube)</b> <small>${kcTxt('')} · dipakai .down</small><button type="button" class="mini" data-a="kc" data-n="">Key</button></li>
    ${(r.api || []).map(a => `<li><b>${esc(a.nama)}</b> <small>${esc(a.ket || '')} · ${kcTxt(a.nama)}</small><button type="button" class="mini" data-a="kc" data-n="${esc(a.nama)}">Key</button><button type="button" class="mini" data-a="aubah" data-n="${esc(a.nama)}">Ubah</button><button type="button" class="mini" data-a="ahapus" data-n="${esc(a.nama)}">Hapus</button></li>`).join('')}</ul>
    <p class="hint">Tambah API baru (nama + API key), lalu di tab Perintah pilih "API key dari" dan tulis {apikey} di alamat, header, atau badan.</p>
    <p class="err" id="baErr" role="alert"></p><div class="row"><button type="button" class="btn ghost" data-a="tutup">Tutup</button><button type="button" class="btn" data-a="abaru">+ API baru</button></div>`;
  const formApi = () => { const a = S.edit; return `${tabs()}<form id="aiForm"><h3>${a.nama ? 'Ubah API ' + esc(a.nama) : 'API baru'}</h3>
    <label class="fld">Nama API (huruf kecil/angka)<input id="aNama" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(a.nama || '')}"${a.nama ? ' readonly' : ''} required></label>
    <label class="fld">Keterangan<input id="aKet" maxlength="100" autocomplete="off" value="${esc(a.ket || '')}"></label>
    <label class="fld">Tambah API key (satu per baris, bebas banyak; tidak ditampilkan)<textarea id="aKey" class="key-mask" rows="3" autocomplete="off" spellcheck="false"></textarea></label>
    <p class="hint">Tiap key dibatasi 50 per hari (bisa diubah di tombol Key), otomatis pindah kalau habis.</p>
    <p class="err" id="baErr" role="alert"></p><div class="row"><button type="button" class="btn ghost" data-a="abatal">Batal</button><button class="btn">Simpan</button></div></form>`; };
  const draw = () => { root.innerHTML = S.tab === 'cmd' ? (S.edit ? formCmd() : listCmd()) : (S.edit ? formApi() : listApi()); };
  const reload = async () => { r = await botLoad(); };
  root.onclick = async e => {
    const t = e.target.closest('[data-t]');
    if (t) { if (t.dataset.t === 'pf') { botPfEdit(); return; } S.tab = t.dataset.t; S.edit = null; draw(); return; }
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, n = b.dataset.n;
    if (a === 'tutup') d.close();
    else if (a === 'baru') { S.edit = { jenis: 'teks' }; draw(); }
    else if (a === 'batal' || a === 'abatal') { S.edit = null; draw(); }
    else if (a === 'ubah') { S.edit = Object.assign({}, r.perintah.find(p => p.nama === n), { unggah: UNG.has(n) }); draw(); }
    else if (a === 'coba') { d.close(); const x = $('#botTxt'); if (x) { x.value = '.' + n + ' '; x.focus(); } }
    else if (a === 'hapus') {
      if (!(await konfirm(`Hapus perintah .${n}?`))) return;
      try { await rpc('bot_owner_hapus', { p_nama: n }); await reload(); draw(); } catch (x) { err(botEx(x)); }
    }
    else if (a === 'kc') botKunci(n || '', async () => { await loadKc(); draw(); });
    else if (a === 'abaru') { S.edit = {}; draw(); }
    else if (a === 'aubah') { S.edit = Object.assign({}, (r.api || []).find(p => p.nama === n)); draw(); }
    else if (a === 'ahapus') {
      if (!(await konfirm(`Hapus API ${n}? Perintah yang memakainya akan dinonaktifkan.`))) return;
      try { await rpc('bot_owner_api_hapus', { p_nama: n }); await reload(); draw(); } catch (x) { err(botEx(x)); }
    }
  };
  root.onchange = e => {
    if (e.target.name === 'cJenis') { const api = e.target.value === 'api'; q('#cTeks').hidden = api; q('#cApi').hidden = !api; }
    else if (e.target.id === 'cMet') q('#cBdyW').hidden = e.target.value !== 'POST';
  };
  root.onsubmit = async e => {
    e.preventDefault(); err('');
    try {
      if (e.target.id === 'baForm') {
        const api = q('input[name="cJenis"]:checked').value === 'api', v = id => (q('#' + id) || {}).value || '';
        const x = await rpc('bot_owner_simpan', { p_data: { lama: S.edit.nama || '', nama: v('cNama'), jenis: api ? 'api' : 'teks', keterangan: v('cKet'), argumen: v('cArg'), balasan: v('cBalas'),
          metode: v('cMet') || 'GET', api_nama: v('cApiN'), url: v('cUrl'), header: v('cHdr'), badan: v('cBdy'), templat: v('cTpl'), jalur: v('cJalur'), keluaran: v('cOut') || 'auto',
          min_rank: +v('cRank') || 0, jeda: v('cJeda') === '' ? 5 : +v('cJeda'), kuota: +v('cKuota') || 0, aktif: q('#cAktif').checked } });
        if (x.error) { err(botErr(x)); return; }
        if (api) { try { await rpc('bot_owner_unggah', { p_nama: x.nama, p_nilai: q('#cUng').checked }); } catch (e1) { if (q('#cUng').checked) { err('Tersimpan, tapi opsi gambar gagal: ' + botEx(e1)); await reload(); return; } } }
      } else {
        const x = await rpc('bot_owner_api_simpan', { p_nama: q('#aNama').value, p_kunci: '', p_ket: q('#aKet').value });
        if (x.error) { err(botErr(x)); return; }
        const ks = q('#aKey').value.split('\n').map(z => z.trim()).filter(Boolean);
        if (ks.length) { const y = await rpc('bot_owner_kunci_tambah', { p_api: q('#aNama').value.trim().toLowerCase(), p_daftar: ks, p_batas: 50 }); if (y.error) { err('API tersimpan, tapi key gagal: ' + botErr(y)); await reload(); await loadKc(); return; } }
      }
      await reload(); await loadKc(); try { const u = await rpc('bot_unggah_daftar', { p_token: tokenNow() }); UNG = new Set(((u && u.perintah) || []).map(x => x.nama)); } catch (e2) { /* abaikan */ }
      S.edit = null; draw(); kabar('Tersimpan ✓');
    } catch (x2) { err(botEx(x2)); }
  };
  draw();
}

/* ---------- kirim gambar ke perintah (mis. .removebg): unggah ke CDN Reels (Yonz) -> link otomatis jadi argumen ---------- */
const BOT_UP_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/bot-upload';
const BOT_UP_ERR = { sesi_habis: 'Sesi habis. Masuk lagi.', file_terlalu_besar: 'Gambar terlalu besar (maks 10 MB).', file_kosong: 'File kosong.', bukan_gambar: 'File harus gambar JPG / PNG / WebP / GIF.',
  batas_unggah: 'Batas 30 unggahan per jam tercapai. Coba lagi nanti.', diblokir: 'Kamu sedang diblokir.', belum_aktif: 'Jalankan bot-v4-setup.sql dulu.', database_gagal: 'Database bermasalah. Coba lagi.',
  yonz_gagal: 'CDN menolak gambar / sedang gangguan. Coba lagi.', yonz_url: 'CDN menerima, tapi alamat file tidak terbaca.', server_gagal: 'Fungsi bot-upload bermasalah.' };
let BOT_UP = null;   // unggahan terakhir { cmd, url }
function botRetryPaint() {
  const b = $('#botRetry'); if (!b) return;
  if (!BOT_UP) { b.hidden = true; return; }
  b.hidden = false; b.textContent = '↻ .' + BOT_UP.cmd; b.title = 'Kirim ulang link gambar terakhir ke .' + BOT_UP.cmd;
  b.onclick = () => botSend('.' + BOT_UP.cmd + ' ' + BOT_UP.url);
}
function botShrink(file, side) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const r = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? ok(b) : no(new Error('baca')), 'image/jpeg', 0.9);
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('baca')); };
    img.src = u;
  });
}
async function botGambar() {
  let list = [];
  try { const r = await rpc('bot_unggah_daftar', { p_token: tokenNow() }); if (r.error) throw new Error(r.error); list = r.perintah || []; } catch (e) { return kabar('Fitur gambar belum aktif: ' + botEx(e)); }
  if (!list.length) return kabar('Belum ada perintah yang menerima gambar. Owner: buka 🛠 Kelola bot, ubah perintah, centang "Terima gambar".');
  const d = dlg('botUpDlg', `<form id="buForm"><h2>🖼 Kirim gambar ke bot</h2>
    <label class="fld">Perintah<select id="buCmd">${list.map(c => `<option value="${esc(c.nama)}"${BOT_UP && BOT_UP.cmd === c.nama ? ' selected' : ''}>.${esc(c.nama)}${c.keterangan ? ' — ' + esc(c.keterangan) : ''}</option>`).join('')}</select></label>
    <label class="fld">Pilih gambar<input type="file" id="buFile" accept="image/*"></label>
    <label class="chk"><input type="checkbox" id="buMan"> Manual (hanya unggah ke CDN, kirim ke API sendiri)</label>
    <p class="hint">Gambar diunggah ke CDN (sama seperti Reels), lalu link-nya otomatis dipakai perintah. Mode manual: link CDN ditaruh di kolom chat, kamu tekan Kirim sendiri (berguna kalau API sedang error: gambar tetap sudah di CDN, tombol ↻ bisa kirim ulang).</p>
    <p class="err" id="buErr" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="buX">Batal</button><button class="btn" id="buGo">Unggah</button></div></form>`, 'pay');
  const err = t => { $('#buErr').textContent = t; };
  $('#buX').onclick = () => d.close();
  $('#buForm').onsubmit = async e => {
    e.preventDefault(); err('');
    let f = $('#buFile').files[0]; if (!f) return err('Pilih gambar dulu.');
    const go = $('#buGo'); go.disabled = true; go.textContent = 'Mengunggah…';
    try {
      if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type) || f.size > 8 * 1024 * 1024) f = await botShrink(f, 2048);
      const fd = new FormData(); fd.append('token', tokenNow() || ''); fd.append('file', f, 'gambar.' + (/png/.test(f.type) ? 'png' : /webp/.test(f.type) ? 'webp' : /gif/.test(f.type) ? 'gif' : 'jpg'));
      const h = { apikey: cfg.SUPABASE_ANON_KEY };
      if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e1) { /* lanjut */ } }
      const res = await fetch(BOT_UP_EDGE, { method: 'POST', headers: h, body: fd });
      if (res.status === 404) throw new Error('Fungsi bot-upload belum dipasang di Supabase (lihat README v147).');
      if (res.status === 401 || res.status === 403) throw new Error('Fungsi bot-upload menolak: matikan "Enforce JWT Verification" di pengaturan fungsinya.');
      let j = null; try { j = await res.json(); } catch (e2) { /* abaikan */ }
      if (!j) throw new Error('Balasan server tidak dikenal (HTTP ' + res.status + ').');
      if (j.error) throw new Error((BOT_UP_ERR[j.error] || 'Unggah gagal.') + (j.detail ? ' (' + String(j.detail).slice(0, 80) + ')' : ''));
      if (!j.url) throw new Error('Balasan server tidak berisi alamat gambar.');
      BOT_UP = { cmd: $('#buCmd').value, url: j.url }; botRetryPaint();
      const manual = $('#buMan').checked; d.close();
      if (manual) { const t = $('#botTxt'); if (t) { t.value = '.' + BOT_UP.cmd + ' ' + BOT_UP.url; t.focus(); } kabar('Gambar sudah di CDN. Tekan Kirim untuk memakainya.'); }
      else await botSend('.' + BOT_UP.cmd + ' ' + BOT_UP.url);
    } catch (x) { err(x.message || 'Unggah gagal.'); go.disabled = false; go.textContent = 'Unggah'; }
  };
}

/* ---------- kelola banyak API key (Owner). Isi key TIDAK pernah ditampilkan ---------- */
async function botKunci(api, done) {
  api = api || '';
  const d = dlg('botKcDlg', '<div id="kcRoot"><p class="hint">Memuat…</p></div>', 'pay');
  if (done) d.onDlgClose = done;
  const root = d.querySelector('#kcRoot'), q = z => root.querySelector(z), nm = api || 'Bawaan (dongtube)';
  let st = null;
  const err = t => { const e = q('#kcErr'); if (e) e.textContent = t; };
  const load = async () => { st = await rpc('bot_owner_kunci_daftar', { p_api: api }); if (st.error) throw new Error(st.error); };
  const draw = () => {
    const ks = st.kunci || [];
    root.innerHTML = `<h2>🔑 Key API — ${esc(nm)}</h2>
      <p class="hint">Isi key tidak ditampilkan. Tiap key dibatasi per hari (bawaan 50). Kalau habis atau ditolak API, bot otomatis pindah ke key berikutnya.</p>
      <ul class="bot-list">${ks.length ? ks.map(k => `<li><b>${k.id === st.aktif_id ? '▶ ' : ''}${esc(k.label)}</b> <small>${k.pakai}/${k.batas} hari ini · ${!k.aktif ? 'nonaktif' : k.ditolak ? 'ditolak API' : k.pakai >= k.batas ? 'habis' : k.id === st.aktif_id ? 'dipakai sekarang' : 'siap'}</small>
        <button type="button" class="mini" data-a="${k.aktif ? 'nonaktif' : 'aktif'}" data-id="${k.id}">${k.aktif ? 'Matikan' : 'Aktifkan'}</button><button type="button" class="mini" data-a="reset" data-id="${k.id}">Reset</button><button type="button" class="mini" data-a="hapus" data-id="${k.id}" data-l="${esc(k.label)}">Hapus</button></li>`).join('') : '<li class="note">Belum ada key.</li>'}</ul>
      <div class="row"><button type="button" class="btn ghost" data-a="ganti">⇄ Ganti key sekarang</button></div>
      <form id="kcForm"><label class="fld">Tambah key (satu per baris, bebas banyak)<textarea id="kcNew" class="key-mask" rows="3" spellcheck="false" autocomplete="off"></textarea></label>
        <label class="fld">Batas per key per hari<input id="kcLim" type="number" min="1" max="100000" value="${ks.length ? ks[0].batas : 50}"></label>
        <p class="err" id="kcErr" role="alert"></p>
        <div class="row"><button type="button" class="btn ghost" data-a="batas">Terapkan batas ke semua key</button><button class="btn">Tambah</button></div></form>
      <div class="row"><button type="button" class="btn ghost" data-a="tutup">Tutup</button></div>`;
  };
  const ulang = async () => { try { await load(); draw(); } catch (e) { root.innerHTML = `<p class="err">${esc(botEx(e))}</p><div class="row"><button type="button" class="btn ghost" data-a="tutup">Tutup</button></div>`; } };
  root.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, id = +b.dataset.id;
    try {
      if (a === 'tutup') { d.close(); return; }
      if (a === 'hapus') { if (!(await konfirm(`Hapus ${b.dataset.l}?`))) return; const x = await rpc('bot_owner_kunci_ubah', { p_id: id, p_aksi: 'hapus' }); if (x.error) return err(botErr(x)); }
      else if (a === 'aktif' || a === 'nonaktif' || a === 'reset') { const x = await rpc('bot_owner_kunci_ubah', { p_id: id, p_aksi: a }); if (x.error) return err(botErr(x)); }
      else if (a === 'ganti') { const x = await rpc('bot_owner_kunci_ganti', { p_api: api }); if (x.error) return err(botErr(x)); kabar('Sekarang memakai ' + (x.label || 'key lain')); }
      else if (a === 'batas') { const x = await rpc('bot_owner_kunci_batas', { p_api: api, p_batas: +q('#kcLim').value || 50 }); if (x.error) return err(botErr(x)); kabar('Batas diterapkan ✓'); }
      await ulang();
    } catch (x2) { err(botEx(x2)); }
  };
  root.onsubmit = async e => {
    e.preventDefault(); err('');
    const ks = q('#kcNew').value.split('\n').map(z => z.trim()).filter(Boolean);
    if (!ks.length) return err('Tempel minimal satu key.');
    try {
      const x = await rpc('bot_owner_kunci_tambah', { p_api: api, p_daftar: ks, p_batas: +q('#kcLim').value || 50 });
      if (x.error) return err(botErr(x));
      await ulang(); kabar(`${x.ditambah} key ditambah${x.dilewati ? ', ' + x.dilewati + ' sudah ada' : ''} ✓`);
    } catch (x2) { err(botEx(x2)); }
  };
  await ulang();
}
