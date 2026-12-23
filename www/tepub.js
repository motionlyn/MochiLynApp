/* BOT TELE UNTUK SEMUA ORANG (v53): halaman #tele, menu J. Perlu akun chat (daftar gratis di Chat). Sama seperti Bot WA (wapub.js), bedanya platform.
   Pilihan sengaja sedikit: 1) nama bot + owner bot, 2) token dari @BotFather, 3) maksimal 5 perintah buatan (REST API + API key).
   Bot-nya jalan di panel Pterodactyl (tele-bot/publik.js, banyak bot dalam satu proses) lewat Supabase (telepub-setup.sql).
   Panel Owner yang lengkap (satu bot khusus owner) ada di #tele-owner (tele.js).
   Memakai: app, esc, $, rpc, chat, isOwner, openChat, route, saveChat (app.js). */
'use strict';

const TP = { tok: 0, info: null, built: false, filled: false, msgT: 0 };
const TP_STATE = {
  online: ['Online', 'ok'], connecting: ['Menyambung ke Telegram…', 'wait'], antre: ['Menunggu slot (server bot sedang penuh)', 'wait'],
  belum_token: ['Belum ada token @BotFather', 'off'], token_salah: ['Token ditolak Telegram (salah / dicabut)', 'off'], berhenti: ['Dimatikan', 'off'], offline: ['Offline', 'off']
};
const TP_ERR = {
  sesi_habis: 'Sesi habis. Masuk lagi lewat akun chat.', bot_belum_dibuat: 'Simpan nama bot dulu.', antrean_penuh: 'Masih ada perintah yang diproses bot. Tunggu sebentar.',
  token_tidak_valid: 'Token tidak valid. Bentuknya seperti 123456789:AAH... (salin utuh dari @BotFather).', token_dipakai: 'Token itu sudah dipakai bot lain.',
  token_belum_diisi: 'Isi token @BotFather dulu.', terlalu_sering: 'Terlalu sering ganti token (maks 6 per jam). Coba lagi nanti.', nama_tidak_valid: 'Nama bot 1-30 karakter.',
  owner_tidak_valid: 'Nama owner maksimal 30 karakter.', id_tidak_valid: 'ID Telegram owner harus angka (5-20 digit). Ketik /id ke bot untuk melihatnya.',
  penuh: 'Slot bot server sudah penuh. Hubungi owner website.',
  nama_perintah_tidak_valid: 'Nama perintah hanya huruf kecil / angka / _, maks 20.', nama_dicadangkan: 'Nama itu sudah dipakai perintah bawaan (start, menu, help, ping, info, owner, id, harga, prem, web).',
  url_tidak_valid: 'URL harus diawali http:// atau https:// dan tanpa spasi.', metode_tidak_valid: 'Metode harus GET atau POST.', key_mode_tidak_valid: 'Penempatan API key tidak valid.',
  key_terlalu_panjang: 'API key terlalu panjang (maks 300).', isian_terlalu_panjang: 'Ada isian yang terlalu panjang.', batas_5: 'Batas 5 perintah buatan tercapai. Hapus satu dulu.'
};
const tpErr = e => TP_ERR[e] || ('Gagal: ' + e);
const tpFmt = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };
const tpTok = () => (chat && chat.token) || '';

function tpMsg(t, bad) {
  const el = $('#tpMsg'); if (!el) return;
  el.textContent = t; el.className = bad ? 'err' : 'hint';
  clearTimeout(TP.msgT); if (t) TP.msgT = setTimeout(() => { const e = $('#tpMsg'); if (e) e.textContent = ''; }, 8000);
}

function viewTelePublik() {
  document.title = 'Bot Tele – MochiLyn';
  TP.tok++; TP.built = false; TP.info = null; TP.filled = false;
  const back = '<a class="back" href="#">Menu utama</a>';
  const own = isOwner() ? '<section class="notice wa-card" id="tpOwn"></section>' : '';
  if (!chat || !chat.token) {
    app.innerHTML = `${back}<h1>Bot Telegram</h1><section class="notice wa-card"><h2>Masuk dulu</h2><p>Setiap orang bisa punya bot Telegram sendiri: tempel token dari @BotFather, isi nama bot + owner, dan tambah sampai 5 perintah dengan REST API + API key. Bot memakai akun chat-mu. Belum punya akun? Daftar gratis di Chat.</p><button type="button" class="btn" id="tpLogin">Masuk / Daftar</button></section>${own}`;
    $('#tpLogin').onclick = () => { if (typeof loginGo === 'function') return loginGo('Masuk atau daftar dulu.'); $('#chatDlg').addEventListener('close', () => route(), { once: true }); openChat(); };
    if (isOwner()) tpOwnerLoad();
    return;
  }
  app.innerHTML = `${back}<h1>Bot Telegram</h1><p class="note" id="tpLoad">Memuat…</p><div id="tpBox"></div>${own}`;
  if (isOwner()) tpOwnerLoad();
  tpLoop(TP.tok);
}

async function tpLoop(my) {
  if (my !== TP.tok || location.hash !== '#tele') return;
  await tpPoll();
  setTimeout(() => tpLoop(my), document.hidden ? 10000 : 3000);
}

async function tpPoll() {
  const my = TP.tok;
  try {
    const r = await rpc('tp_info', { p_token: tpTok() });
    if (my !== TP.tok) return;
    if (r && r.error) {
      if (r.error === 'sesi_habis') { saveChat(null); return route(); }
      const l = $('#tpLoad'); if (l) { l.hidden = false; l.textContent = tpErr(r.error); } return;
    }
    if (!r || typeof r !== 'object') throw new Error('balasan kosong');
    TP.info = r;
    if (!TP.built) tpBuild();
    tpPaint();
  } catch (e) {
    const l = $('#tpLoad');
    const miss = /tp_info|PGRST202|404/.test(String(e.message));
    if (l && !TP.built) { l.hidden = false; l.textContent = miss ? 'Fungsi database belum ada. Jalankan telepub-setup.sql di Supabase > SQL Editor.' : 'Gagal memuat: ' + e.message; }
    else if (TP.built) tpMsg('Koneksi ke server terputus, mencoba lagi…', true);
  }
}

/* ---------- kerangka (dibuat sekali supaya isian tidak hilang saat data diperbarui) ---------- */
function tpBuild() {
  TP.built = true;
  const l = $('#tpLoad'); if (l) l.hidden = true;
  $('#tpBox').innerHTML = `
  <section class="notice wa-card"><div id="tpSt"></div><p id="tpMsg" class="hint" aria-live="polite"></p><div id="tpLast"></div></section>

  <section class="notice wa-card"><h2>1. Nama bot &amp; owner</h2>
    <label class="fld">Nama bot<input id="tpNama" maxlength="30" autocomplete="off" placeholder="MochiLyn Bot"></label>
    <label class="fld">Nama owner bot<input id="tpOn" maxlength="30" autocomplete="off" placeholder="namamu"></label>
    <label class="fld">ID Telegram owner (opsional, tampil di /owner)<input id="tpOid" inputmode="numeric" autocomplete="off" placeholder="123456789"></label>
    <p class="hint">Cara tahu ID-mu: buka bot kamu di Telegram, ketik <b>/id</b>.</p>
    <button type="button" class="btn" id="tpSave">Simpan</button>
  </section>

  <section class="notice wa-card"><h2>2. Token bot (@BotFather)</h2>
    <div id="tpTokInfo"></div>
    <div id="tpTokForm">
      <label class="fld">Token dari @BotFather<input id="tpBt" type="password" maxlength="80" autocomplete="off" autocapitalize="none" placeholder="123456789:AAH..."></label>
      <button type="button" class="btn" id="tpBtSave">Pasang token &amp; nyalakan bot</button>
      <p class="hint">Di Telegram: cari <b>@BotFather</b> &gt; <code>/newbot</code> &gt; ikuti langkahnya &gt; salin token. Token disimpan di database server bot, tidak pernah ditampilkan lagi di website, dan hanya dipakai program bot untuk menjalankan bot-mu. Kalau mau mencabutnya: tombol <b>Lepas token</b>, atau <code>/revoke</code> di @BotFather.</p>
    </div>
    <div class="row wa-row" id="tpCtl"><button type="button" class="mini" id="tpStart">Nyalakan</button><button type="button" class="mini" id="tpRestart">Restart</button><button type="button" class="mini" id="tpStop">Matikan</button><button type="button" class="mini danger" id="tpUnset">Lepas token</button></div>
  </section>

  <section class="notice wa-card"><h2>3. Perintah buatan <span id="tpCnt"></span></h2>
    <p class="hint">Bawaan: /start /menu /ping /info /owner /id, plus fitur website: <b>/harga</b> (cari harga barang), <b>/prem</b> (aplikasi premium), <b>/web</b> (link website). Kamu bisa tambah <b>5 perintah baru</b> yang memanggil REST API.</p>
    <div id="tpCmds"></div>
    <details class="wa-card" id="tpFormBox"><summary><b id="tpFormTitle">+ Tambah perintah</b></summary>
      <label class="fld">Tempel cURL (opsional, mengisi form di bawah)<textarea id="tpCurl" rows="3" placeholder="curl -H 'x-api-key: KUNCI' 'https://api.contoh.com/ai?text=halo'"></textarea></label>
      <button type="button" class="mini" id="tpCurlGo">Isi dari cURL</button>
      <label class="fld">Nama perintah (huruf kecil / angka / _)<input id="tpCn" maxlength="20" autocomplete="off" autocapitalize="none" placeholder="ai"></label>
      <label class="fld">Keterangan di /menu (opsional)<input id="tpCk" maxlength="80" autocomplete="off"></label>
      <label class="fld">URL REST API<input id="tpCu" maxlength="600" autocomplete="off" autocapitalize="none" placeholder="https://api.contoh.com/ai?text={q}"></label>
      <p class="hint"><code>{q}</code> = teks setelah perintah (mis. <i>/ai halo</i> &rarr; halo). <code>{nama}</code> = nama pengirim. <code>{apikey}</code> = API key (kalau key ditaruh di URL).</p>
      <label class="fld">Metode<select id="tpCm"><option value="GET">GET</option><option value="POST">POST (body JSON)</option></select></label>
      <label class="fld">API key<input id="tpCkey" type="password" maxlength="300" autocomplete="off" placeholder="kosong = tanpa key (atau pakai key lama saat mengubah)"></label>
      <label class="fld">Penempatan API key<select id="tpCkm">
        <option value="url">Di URL (tulis {apikey} di URL)</option>
        <option value="query">Otomatis tambah ?apikey=KEY</option>
        <option value="xapikey">Header x-api-key</option>
        <option value="bearer">Header Authorization: Bearer</option></select></label>
      <label class="fld" id="tpCbWrap">Body JSON (hanya POST, opsional)<textarea id="tpCb" rows="2" maxlength="600" placeholder='{"prompt":"{q}"}'></textarea></label>
      <label class="fld">Jalur hasil (opsional)<input id="tpCj" maxlength="80" autocomplete="off" autocapitalize="none" placeholder="result.text"></label>
      <p class="hint">Jalur hasil = bagian JSON yang dikirim sebagai balasan, mis. <code>data.0.answer</code>. Kosong = dicari otomatis. Kalau hasilnya link gambar / video / audio, bot mengirimnya sebagai media.</p>
      <div class="row wa-row"><button type="button" class="btn" id="tpCmdSave">Simpan perintah</button><button type="button" class="mini" id="tpCmdClr">Kosongkan form</button></div>
    </details>
  </section>

  <section class="notice wa-card"><h2>Log bot</h2>
    <pre class="wa-log" id="tpLog" tabindex="0"></pre>
    <button type="button" class="mini" id="tpLogClr">Bersihkan log</button>
  </section>

  <details class="notice wa-card"><summary><b>Aturan &amp; keamanan</b></summary>
    <ul class="wa-steps">
      <li>Awalan perintah selalu garis miring (<code>/</code>). Bot hanya menjawab perintah yang dikenal, selain itu diam. Di grup, perintah ditulis <code>/perintah</code> atau <code>/perintah@namabot</code>.</li>
      <li>Batas: 1 perintah per 3 detik per pengirim dan maksimal 15 balasan per menit per bot. Saat API dipanggil, bot terlihat <i>sedang mengetik</i>.</li>
      <li>Token @BotFather dan API key hanya tersimpan di server bot dan tidak pernah ditampilkan lagi. Alamat lokal / internal ditolak.</li>
      <li>Satu akun satu bot, dan satu token tidak boleh dipakai dua bot (Telegram menolak dua pembaca untuk token yang sama).</li>
    </ul>
  </details>`;

  const aksi = (a, ok, konfirmasi) => async () => {
    if (konfirmasi && !(await konfirm(konfirmasi))) return;
    tpMsg('Mengirim perintah…');
    try {
      const r = await rpc('tp_aksi', { p_token: tpTok(), p_aksi: a });
      if (r && r.error) return tpMsg(tpErr(r.error), true);
      tpMsg(ok || 'Perintah dikirim. Bot mengambilnya dalam beberapa detik.'); tpPoll();
    } catch (e) { tpMsg('Gagal: ' + e.message, true); }
  };
  $('#tpSave').onclick = () => tpSimpan(false);
  $('#tpStart').onclick = aksi('start');
  $('#tpRestart').onclick = aksi('restart');
  $('#tpStop').onclick = aksi('stop');
  $('#tpBtSave').onclick = async () => {
    try {
      if (!TP.info.ada && !(await tpSimpan(true))) return;
      const r = await rpc('tp_token_simpan', { p_token: tpTok(), p_bot_token: $('#tpBt').value });
      if (r && r.error) return tpMsg(tpErr(r.error), true);
      $('#tpBt').value = ''; tpMsg('Token dipasang. Bot dinyalakan dalam beberapa detik.'); tpPoll();
    } catch (e) { tpMsg('Gagal: ' + e.message, true); }
  };
  $('#tpUnset').onclick = async () => {
    if (!(await konfirm('Lepas token? Bot berhenti dan token dihapus dari database. Pasang lagi kalau mau menyalakannya.'))) return;
    try { const r = await rpc('tp_token_hapus', { p_token: tpTok() }); if (r && r.error) return tpMsg(tpErr(r.error), true); tpMsg('Token dilepas.'); tpPoll(); }
    catch (e) { tpMsg('Gagal: ' + e.message, true); }
  };
  $('#tpCm').onchange = () => { $('#tpCbWrap').hidden = $('#tpCm').value !== 'POST'; };
  $('#tpCbWrap').hidden = true;
  $('#tpCurlGo').onclick = tpIsiCurl;
  $('#tpCmdSave').onclick = tpCmdSimpan;
  $('#tpCmdClr').onclick = () => tpForm(null);
  $('#tpCmds').onclick = async ev => {
    const d = ev.target.closest('[data-del]'), e = ev.target.closest('[data-edit]');
    if (d) {
      if (!(await konfirm('Hapus perintah /' + d.dataset.del + '?'))) return;
      try { await rpc('tp_cmd_hapus', { p_token: tpTok(), p_nama: d.dataset.del }); tpPoll(); } catch (x) { tpMsg('Gagal: ' + x.message, true); }
    } else if (e) {
      const c = (TP.info.cmds || []).find(z => z.nama === e.dataset.edit);
      if (c) { tpForm(c); $('#tpFormBox').open = true; $('#tpFormBox').scrollIntoView({ block: 'nearest' }); }
    }
  };
  $('#tpLogClr').onclick = async () => { try { await rpc('tp_log_hapus', { p_token: tpTok() }); tpPoll(); } catch (e) { tpMsg('Gagal: ' + e.message, true); } };
}

async function tpSimpan(diam) {
  try {
    const r = await rpc('tp_simpan', { p_token: tpTok(), p_nama_bot: $('#tpNama').value, p_owner_nama: $('#tpOn').value, p_owner_id: $('#tpOid').value });
    if (r && r.error) { tpMsg(tpErr(r.error), true); return false; }
    if (!diam) tpMsg('Tersimpan. Bot memakainya dalam beberapa detik.');
    if (TP.info) TP.info.ada = true;
    tpPoll();
    return true;
  } catch (e) { tpMsg('Gagal: ' + e.message, true); return false; }
}

/* ---------- form perintah ---------- */
function tpForm(c) {
  $('#tpFormTitle').textContent = c ? 'Ubah perintah /' + c.nama : '+ Tambah perintah';
  $('#tpCn').value = c ? c.nama : ''; $('#tpCn').readOnly = !!c;
  $('#tpCk').value = c ? c.keterangan : ''; $('#tpCu').value = c ? c.url : '';
  $('#tpCm').value = c ? c.metode : 'GET'; $('#tpCkm').value = c ? c.key_mode : 'url';
  $('#tpCkey').value = ''; $('#tpCkey').placeholder = c && c.ada_key ? 'kosong = pakai key lama (' + c.key_samar + ')' : 'kosong = tanpa key';
  $('#tpCb').value = c ? c.body : ''; $('#tpCj').value = c ? c.jalur : ''; $('#tpCurl').value = '';
  $('#tpCbWrap').hidden = $('#tpCm').value !== 'POST';
}

async function tpCmdSimpan() {
  try {
    const r = await rpc('tp_cmd_simpan', {
      p_token: tpTok(), p_nama: $('#tpCn').value, p_ket: $('#tpCk').value, p_url: $('#tpCu').value, p_metode: $('#tpCm').value,
      p_key_mode: $('#tpCkm').value, p_key: $('#tpCkey').value, p_body: $('#tpCb').value, p_jalur: $('#tpCj').value
    });
    if (r && r.error) return tpMsg(tpErr(r.error), true);
    tpForm(null); $('#tpFormBox').open = false; tpMsg('Perintah /' + r.nama + ' disimpan.'); tpPoll();
  } catch (e) { tpMsg('Gagal: ' + e.message, true); }
}

/* cURL sederhana: URL, -X, -H (x-api-key / Authorization Bearer), -d / --data / --data-raw */
function tpIsiCurl() {
  const t = $('#tpCurl').value.replace(/\\\r?\n/g, ' ').trim();
  if (!t) return tpMsg('Tempel perintah cURL dulu.', true);
  const tok = []; t.replace(/"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g, (_, a, b, c) => { tok.push(a !== undefined ? a.replace(/\\(.)/g, '$1') : b !== undefined ? b : c); return ''; });
  let url = '', met = '', body = '', key = '', km = 'url';
  for (let i = 0; i < tok.length; i++) {
    const x = tok[i];
    if (/^https?:\/\//i.test(x)) url = x;
    else if (x === '-X' || x === '--request') met = (tok[++i] || '').toUpperCase();
    else if (x === '-H' || x === '--header') {
      const h = tok[++i] || '', k = h.split(':')[0].trim().toLowerCase(), v = h.slice(h.indexOf(':') + 1).trim();
      if (k === 'x-api-key') { key = v; km = 'xapikey'; }
      else if (k === 'authorization' && /^bearer\s+/i.test(v)) { key = v.replace(/^bearer\s+/i, ''); km = 'bearer'; }
    } else if (x === '-d' || x === '--data' || x === '--data-raw' || x === '--data-binary') { body = tok[++i] || ''; if (!met) met = 'POST'; }
  }
  if (!url) return tpMsg('URL tidak ditemukan di cURL.', true);
  $('#tpCu').value = url; $('#tpCm').value = met === 'POST' ? 'POST' : 'GET'; $('#tpCb').value = body; $('#tpCkm').value = km; $('#tpCkey').value = key;
  $('#tpCbWrap').hidden = $('#tpCm').value !== 'POST';
  tpMsg('Form terisi dari cURL. Ganti kata pencarian dengan {q}, lalu beri nama perintah dan simpan.');
}

/* ---------- isi dinamis ---------- */
function tpPaint() {
  const i = TP.info; if (!i) return;
  if (!TP.filled) {
    TP.filled = true;
    $('#tpNama').value = i.nama_bot || ''; $('#tpOn').value = i.owner_nama || ''; $('#tpOid').value = i.owner_id || '';
  }
  const age = i.hb_umur;
  const alive = age !== null && age !== undefined && age <= 45;
  const ada = !!i.ada;
  let st = ada ? (TP_STATE[i.state] || [i.state, 'off']) : ['Bot belum dibuat. Simpan nama bot dulu.', 'off'];
  if (ada && i.token_set && !alive && !['belum_token', 'token_salah'].includes(i.state)) st = ['Server bot tidak melapor (perintah tetap diantrekan)', 'off'];
  $('#tpSt').innerHTML = `<div class="wa-badge wa-${st[1]}"><i></i><b>${esc(st[0])}</b></div>
    <div class="wa-grid"><span>Bot</span><b>${esc(i.username || '-')}</b><span>Pesan masuk / keluar</span><b>${i.msg_in || 0} / ${i.msg_out || 0}</b>
    <span>Terakhir lapor</span><b>${age === null || age === undefined ? 'belum pernah' : age + ' detik lalu'}</b></div>`;

  const adaTok = ada && !!i.token_set;
  $('#tpTokInfo').innerHTML = adaTok ? `<p class="note">Token terpasang (ID bot ${esc(i.bot_id_tg || '-')}). Untuk mengganti, tempel token baru di bawah.</p>` : '';
  $('#tpCtl').hidden = !adaTok;
  const jalan = i.state === 'online' || i.state === 'connecting' || i.state === 'antre';
  $('#tpStart').hidden = jalan;
  $('#tpStop').hidden = !jalan;
  $('#tpRestart').hidden = !jalan && i.state !== 'token_salah';

  $('#tpLast').innerHTML = (i.antri && i.antri.length) ? '<p class="hint"><b>Perintah terakhir</b></p><ul class="wa-q">' + i.antri.map(a =>
    `<li class="wa-q-${esc(a.status)}"><span>${esc(a.aksi)}</span><em>${esc(a.status)}</em>${a.hasil ? `<small>${esc(a.hasil)}</small>` : ''}</li>`).join('') + '</ul>' : '';

  const cm = i.cmds || [];
  $('#tpCnt').textContent = `(${cm.length}/5)`;
  $('#tpCmds').innerHTML = cm.length ? cm.map(c =>
    `<div class="wa-cmd"><div><b>/${esc(c.nama)}</b>${c.keterangan ? ` <small>${esc(c.keterangan)}</small>` : ''}<p>${esc(c.metode)} ${esc(c.url)}${c.ada_key ? ' · key ' + esc(c.key_samar) : ''}</p></div>
     <div class="row wa-row"><button type="button" class="mini" data-edit="${esc(c.nama)}">Ubah</button><button type="button" class="mini danger" data-del="${esc(c.nama)}">Hapus</button></div></div>`).join('')
    : '<p class="note">Belum ada perintah buatan.</p>';

  const lg = $('#tpLog'), stick = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30;
  lg.textContent = (i.log && i.log.length) ? i.log.map(x => `${tpFmt(x.waktu)} [${x.l}] ${x.t}`).join('\n') : 'Belum ada log.';
  if (stick) lg.scrollTop = lg.scrollHeight;
}

/* ---------- khusus Owner website: daftar semua bot + tombol hapus ---------- */
async function tpOwnerLoad() {
  const box = $('#tpOwn'); if (!box) return;
  box.innerHTML = '<h2>Owner</h2><p class="hint"><a href="#tele-owner">Buka Panel Owner (bot khusus owner, token sinkron, kirim pesan, perintah tanpa batas)</a></p><div id="tpOwList"><p class="note">Memuat daftar bot…</p></div>';
  const paint = async () => {
    try {
      const r = await rpc('tp_owner_daftar', {});
      const el = $('#tpOwList'); if (!el) return;
      if (r && r.error) { el.innerHTML = `<p class="note">${esc(r.error === 'bukan_owner' ? 'Login Owner dulu.' : r.error)}</p>`; return; }
      const b = r.bots || [];
      el.innerHTML = b.length ? '<p class="hint"><b>Semua bot pengguna (' + b.length + '/30)</b></p>' + b.map(x =>
        `<div class="wa-cmd"><div><b>${esc(x.akun)}</b> <small>${esc(x.nama_bot)}</small><p>${esc(x.bot_username || 'belum ada bot')} · ${esc(x.state)} · ${x.cmd} perintah · pesan ${x.msg_in}/${x.msg_out}</p></div><button type="button" class="mini danger" data-ow="${x.id}">Hapus</button></div>`).join('')
        : '<p class="note">Belum ada bot pengguna.</p>';
    } catch (e) { const el = $('#tpOwList'); if (el) el.innerHTML = `<p class="note">${/PGRST202|404/.test(e.message) ? 'Jalankan telepub-setup.sql di Supabase.' : esc(e.message)}</p>`; }
  };
  box.onclick = async ev => {
    const d = ev.target.closest('[data-ow]'); if (!d) return;
    if (!(await konfirm('Hapus bot ini beserta token dan perintahnya?'))) return;
    try { await rpc('tp_owner_hapus', { p_id: +d.dataset.ow }); paint(); } catch (e) { kabar('Gagal: ' + e.message); }
  };
  paint();
}

if (location.hash === '#tele' && typeof route === 'function') route();
