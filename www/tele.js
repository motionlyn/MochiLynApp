/* PANEL OWNER BOT TELE (v49, dipindah ke #tele-owner di v53): KHUSUS OWNER. Menu J (#tele) sekarang untuk semua orang (tepub.js).
   Mengontrol bot Telegram yang jalan di panel Pterodactyl (folder tele-bot/) lewat Supabase (telebot-setup.sql): status, nyalakan / restart / matikan, kirim pesan,
   pengaturan, perintah buatan (balasan teks ATAU REST API + API key, tanpa batas jumlah, v53), log. Semua RPC dicek chat_is_owner() di server; halaman ini hanya tampilan. Terpisah dari Bot WA (wabot.js).
   Token BotFather TIDAK lewat website / database: hanya ada di file .env di panel.
   Memakai: app, esc, $, cfg, rpc, isOwner (app.js). */
'use strict';

const TG = { tok: 0, info: null, built: false, newTok: '', msgT: 0 };
const TG_STATE = {
  online: ['Online', 'ok'], connecting: ['Menyambung ke Telegram…', 'wait'], tanpa_token: ['TELEGRAM_BOT_TOKEN belum diisi di .env panel', 'off'],
  token_salah: ['Token BotFather ditolak Telegram', 'off'], berhenti: ['Dimatikan dari website', 'off'], offline: ['Offline', 'off']
};
const TG_ERR = {
  bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', token_belum_dibuat: 'Buat token sinkron dulu (bagian "Sambungkan panel").', antrean_penuh: 'Antrean perintah penuh, tunggu bot memprosesnya.',
  chat_tidak_valid: 'Tujuan tidak valid. Pakai chat ID angka (mis. 123456789 atau -100123456789) atau @namachannel.', teks_tidak_valid: 'Teks kosong atau lebih dari 3000 karakter.',
  nama_tidak_valid: 'Nama tidak valid (perintah: huruf kecil, angka, _ maks 32; nama bot maks 30 karakter).', id_tidak_valid: 'ID Telegram Owner harus angka (5-20 digit). Ketik /id ke bot untuk melihatnya.',
  nama_dicadangkan: 'Nama itu sudah dipakai perintah bawaan (start, help, menu, ping, info, owner, id).', balasan_tidak_valid: 'Balasan kosong atau lebih dari 1000 karakter.',
  url_tidak_valid: 'URL harus diawali http:// atau https:// dan tanpa spasi.', metode_tidak_valid: 'Metode harus GET atau POST.', key_mode_tidak_valid: 'Penempatan API key tidak valid.', isian_terlalu_panjang: 'Ada isian yang terlalu panjang.'
};
const tgErr = e => TG_ERR[e] || ('Gagal: ' + e);
const tgFmtUp = s => { s = +s || 0; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + ' hr ' : '') + (h ? h + ' jam ' : '') + m + ' mnt'; };
const tgJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };

function tgMsg(t, bad) {
  const el = $('#tgMsg'); if (!el) return;
  el.textContent = t; el.className = bad ? 'err' : 'hint';
  clearTimeout(TG.msgT); if (t) TG.msgT = setTimeout(() => { const e = $('#tgMsg'); if (e) e.textContent = ''; }, 8000);
}

function viewTeleBot() {
  document.title = 'Bot Tele – MochiLyn';
  TG.tok++; TG.built = false; TG.info = null;
  if (!isOwner()) {
    app.innerHTML = '<a class="back" href="#tele">Bot Tele</a><section class="notice"><h2>Panel Owner Bot Tele</h2><p>Halaman ini khusus Owner. Login lewat tombol <b>Owner</b> di kanan atas, halaman ini terbuka otomatis setelah masuk.</p></section>';
    return;
  }
  app.innerHTML = '<a class="back" href="#tele">Bot Tele (semua orang)</a><h1>Panel Owner – Bot Telegram</h1><p class="note" id="tgLoad">Memuat…</p><div id="tgBox"></div>';
  tgLoop(TG.tok);
}

async function tgLoop(my) {
  if (my !== TG.tok || location.hash !== '#tele-owner' || !isOwner()) return;
  await tgPoll();
  setTimeout(() => tgLoop(my), document.hidden ? 10000 : 3000);
}

async function tgPoll() {
  const my = TG.tok;
  try {
    const r = await rpc('tg_owner_info', {});
    if (my !== TG.tok) return;
    if (r && r.error) { const l = $('#tgLoad'); if (l) { l.hidden = false; l.textContent = r.error === 'bukan_owner' ? 'Sesi Owner habis. Login ulang.' : r.error; } return; }
    if (!r || typeof r !== 'object') throw new Error('balasan kosong');
    TG.info = r;
    if (!TG.built) tgBuild();
    tgPaint();
  } catch (e) {
    const l = $('#tgLoad');
    const miss = /tg_owner_info|PGRST202|404/.test(String(e.message));
    if (l && !TG.built) { l.hidden = false; l.textContent = miss ? 'Fungsi database belum ada. Jalankan telebot-setup.sql di Supabase > SQL Editor.' : 'Gagal memuat: ' + e.message; }
    else if (TG.built) tgMsg('Koneksi ke server terputus, mencoba lagi…', true);
  }
}

/* ---------- kerangka (dibuat sekali supaya kolom isian tidak hilang saat data diperbarui) ---------- */
function tgBuild() {
  TG.built = true;
  const l = $('#tgLoad'); if (l) l.hidden = true;
  $('#tgBox').innerHTML = `
  <section class="notice wa-card"><div id="tgSt"></div><p id="tgMsg" class="hint" aria-live="polite"></p><div id="tgLast"></div></section>

  <section class="notice wa-card" id="tgSetup"><h2>Sambungkan panel</h2><div id="tgSetupBody"></div></section>

  <section class="notice wa-card" id="tgConn"><h2>Kontrol bot</h2>
    <div class="row wa-row" id="tgCtl"><button type="button" class="mini" id="tgStart">Nyalakan</button><button type="button" class="mini" id="tgRestart">Restart</button><button type="button" class="mini" id="tgStop">Matikan</button></div>
    <p class="hint">Bot Telegram tidak butuh login nomor / QR: cukup token dari @BotFather di file <code>.env</code> panel. Setelah dimatikan dari sini, bot tetap mati walau server panel di-restart, sampai kamu menyalakannya lagi.</p>
  </section>

  <section class="notice wa-card"><h2>Kirim pesan</h2>
    <label class="fld">Tujuan (chat ID atau @channel)<input id="tgTo" inputmode="text" placeholder="123456789 atau -100123456789 atau @namachannel" autocomplete="off" autocapitalize="none"></label>
    <div class="row wa-row"><button type="button" class="mini" id="tgToOwn">Pakai ID Owner</button></div>
    <label class="fld">Pesan<textarea id="tgTxt" rows="3" maxlength="3000"></textarea></label>
    <button type="button" class="btn" id="tgSend">Kirim lewat bot</button>
    <p class="hint">Bot tidak bisa memulai chat dengan orang yang belum menekan /start ke bot. Untuk grup / channel, bot harus sudah jadi anggota (channel: admin).</p>
  </section>

  <section class="notice wa-card"><h2>Pengaturan bot</h2>
    <label class="fld">Nama bot (untuk /menu dan /info)<input id="tgNama" maxlength="30" autocomplete="off"></label>
    <label class="fld">ID Telegram Owner (angka)<input id="tgOwn" inputmode="numeric" placeholder="mis. 123456789" autocomplete="off"></label>
    <label class="wa-chk"><input type="checkbox" id="tgHo"> Bot hanya membalas perintah dari Owner</label>
    <p class="hint">Cara tahu ID-mu: buka bot di Telegram, ketik <b>/id</b>. Selama ID Owner belum diisi, /id tetap dibalas walau mode "hanya Owner" menyala.</p>
    <button type="button" class="btn" id="tgCfgSave">Simpan pengaturan</button>
  </section>

  <section class="notice wa-card"><h2>Perintah buatan <span id="tgCnt"></span></h2>
    <p class="hint">Tanpa batas jumlah. Bawaan: /start /menu /ping /info /owner /id, plus fitur website /harga /prem /web (perintah buatan bernama sama diutamakan). Jenis perintah: balasan teks, atau panggil <b>REST API + API key</b>. Daftar ini juga dipasang ke menu "/" di Telegram (maks 100).</p>
    <div id="tgCmds"></div>
    <details class="wa-card" id="tgFormBox"><summary><b id="tgFormTitle">+ Tambah perintah</b></summary>
      <label class="fld">Nama perintah (huruf kecil / angka / _)<input id="tgCn" maxlength="32" autocomplete="off" autocapitalize="none" placeholder="ai"></label>
      <label class="fld">Keterangan di /menu (opsional)<input id="tgCk" maxlength="100" autocomplete="off"></label>
      <label class="fld">Jenis<select id="tgCt"><option value="teks">Balasan teks</option><option value="api">REST API + API key</option></select></label>
      <div id="tgTeksBox">
        <p class="hint">Di balasan boleh pakai {nama} (nama pengirim), {bot}, {arg} (teks setelah perintah).</p>
        <label class="fld">Balasan<textarea id="tgCb" rows="3" maxlength="1000"></textarea></label>
      </div>
      <div id="tgApiBox" hidden>
        <label class="fld">Tempel cURL (opsional, mengisi form di bawah)<textarea id="tgCurl" rows="3" placeholder="curl -H 'x-api-key: KUNCI' 'https://api.contoh.com/ai?text=halo'"></textarea></label>
        <button type="button" class="mini" id="tgCurlGo">Isi dari cURL</button>
        <label class="fld">URL REST API<input id="tgCu" maxlength="1000" autocomplete="off" autocapitalize="none" placeholder="https://api.contoh.com/ai?text={q}"></label>
        <p class="hint"><code>{q}</code> = teks setelah perintah, <code>{nama}</code> = nama pengirim, <code>{apikey}</code> = API key (kalau key ditaruh di URL).</p>
        <label class="fld">Metode<select id="tgCm"><option value="GET">GET</option><option value="POST">POST (body JSON)</option></select></label>
        <label class="fld">API key<input id="tgCkey" type="password" maxlength="500" autocomplete="off" placeholder="kosong = tanpa key (atau pakai key lama saat mengubah)"></label>
        <label class="fld">Penempatan API key<select id="tgCkm">
          <option value="url">Di URL (tulis {apikey} di URL)</option>
          <option value="query">Otomatis tambah ?apikey=KEY</option>
          <option value="xapikey">Header x-api-key</option>
          <option value="bearer">Header Authorization: Bearer</option></select></label>
        <label class="fld" id="tgCbWrap">Body JSON (hanya POST, opsional)<textarea id="tgCb2" rows="2" maxlength="2000" placeholder='{"prompt":"{q}"}'></textarea></label>
        <label class="fld">Jalur hasil (opsional)<input id="tgCj" maxlength="120" autocomplete="off" autocapitalize="none" placeholder="result.text"></label>
        <p class="hint">Jalur hasil = bagian JSON yang dikirim sebagai balasan, mis. <code>data.0.answer</code>. Kosong = dicari otomatis. Hasil link gambar / video / audio dikirim sebagai media. API key hanya dibaca bot, di sini cuma tampil 3 huruf terakhir.</p>
      </div>
      <div class="row wa-row"><button type="button" class="btn" id="tgCmdSave">Simpan perintah</button><button type="button" class="mini" id="tgCmdClr">Kosongkan form</button></div>
    </details>
  </section>

  <section class="notice wa-card"><h2>Log bot</h2>
    <pre class="wa-log" id="tgLog" tabindex="0"></pre>
    <button type="button" class="mini" id="tgLogClr">Bersihkan log</button>
  </section>

  <details class="notice wa-card"><summary><b>Panduan pasang di Pterodactyl (bersama bot WA)</b></summary>
    <ol class="wa-steps">
      <li>Jalankan <code>telebot-setup.sql</code> di Supabase (sekali). Tidak menyentuh tabel bot WA.</li>
      <li>Di Telegram buka <b>@BotFather</b> &gt; <code>/newbot</code> &gt; salin token bot.</li>
      <li>Di bagian "Sambungkan panel" di atas, tekan <b>Buat token sinkron</b> lalu salin isi <code>.env</code>-nya. Tambahkan token BotFather di baris <code>TELEGRAM_BOT_TOKEN=</code>.</li>
      <li>Panel: buat folder <code>tele-bot</code>, upload <code>index.js</code> dan <code>package.json</code> ke dalamnya, buat <code>tele-bot/.env</code> dari isi tadi. Bot Tele tanpa library, tidak perlu npm install.</li>
      <li>Dua bot di satu server: upload <code>start-semua.js</code> ke folder utama panel, ubah file utama di Startup jadi <code>start-semua.js</code>, restart server. Bot WA tidak diubah dan tetap memakai .env-nya sendiri.</li>
      <li>Status di atas berubah jadi Online. Ketik <code>/id</code> ke bot, isi ID itu di Pengaturan.</li>
      <li>Bot Tele untuk semua orang (menu J): jalankan <code>telepub-setup.sql</code>, upload <code>publik.js</code> + <code>fitur-web.js</code> ke folder <code>tele-bot</code>, ganti <code>start-semua.js</code> di folder utama dengan versi v53.</li>
    </ol>
  </details>`;

  const fire = (aksi, data, ok) => async () => {
    tgMsg('Mengirim perintah…');
    try {
      const r = await rpc('tg_owner_aksi', { p_aksi: aksi, p_data: data ? data() : {} });
      if (r && r.error) return tgMsg(tgErr(r.error), true);
      tgMsg(ok || 'Perintah dikirim. Bot mengambilnya dalam beberapa detik.'); tgPoll();
    } catch (e) { tgMsg('Gagal: ' + e.message, true); }
  };
  $('#tgStart').onclick = fire('start');
  $('#tgRestart').onclick = fire('restart');
  $('#tgStop').onclick = fire('stop');
  $('#tgSend').onclick = fire('kirim', () => ({ chat: $('#tgTo').value, teks: $('#tgTxt').value }), 'Pesan diantrekan, bot mengirimnya sebentar lagi.');
  $('#tgToOwn').onclick = () => { const o = TG.info && TG.info.cfg && TG.info.cfg.owner_id; if (o) $('#tgTo').value = o; else tgMsg('ID Owner belum diisi di Pengaturan.', true); };

  const c = TG.info.cfg;
  $('#tgNama').value = c.nama_bot; $('#tgOwn').value = c.owner_id || ''; $('#tgHo').checked = !!c.hanya_owner;
  $('#tgCfgSave').onclick = async () => {
    try {
      const r = await rpc('tg_owner_cfg', { p_nama: $('#tgNama').value, p_hanya_owner: $('#tgHo').checked, p_owner_id: $('#tgOwn').value });
      tgMsg(r && r.error ? tgErr(r.error) : 'Pengaturan disimpan. Bot memakainya dalam beberapa detik.', !!(r && r.error));
    } catch (e) { tgMsg('Gagal: ' + e.message, true); }
  };
  const tgTipe = () => { const api = $('#tgCt').value === 'api'; $('#tgTeksBox').hidden = api; $('#tgApiBox').hidden = !api; $('#tgCbWrap').hidden = $('#tgCm').value !== 'POST'; };
  $('#tgCt').onchange = tgTipe; $('#tgCm').onchange = tgTipe;
  const tgForm = c => {
    $('#tgFormTitle').textContent = c ? 'Ubah perintah /' + c.nama : '+ Tambah perintah';
    $('#tgCn').value = c ? c.nama : ''; $('#tgCn').readOnly = !!c; $('#tgCk').value = c ? c.keterangan : '';
    const api = !!(c && c.url);
    $('#tgCt').value = api ? 'api' : 'teks';
    $('#tgCb').value = c && !api ? c.balasan : '';
    $('#tgCu').value = api ? c.url : ''; $('#tgCm').value = api ? c.metode : 'GET'; $('#tgCkm').value = api ? c.key_mode : 'url';
    $('#tgCkey').value = ''; $('#tgCkey').placeholder = api && c.ada_key ? 'kosong = pakai key lama (' + c.key_samar + ')' : 'kosong = tanpa key';
    $('#tgCb2').value = api ? c.body : ''; $('#tgCj').value = api ? c.jalur : ''; $('#tgCurl').value = '';
    tgTipe();
  };
  tgTipe();
  $('#tgCmdClr').onclick = () => tgForm(null);
  $('#tgCurlGo').onclick = () => {
    const t = $('#tgCurl').value.replace(/\\\r?\n/g, ' ').trim();
    if (!t) return tgMsg('Tempel perintah cURL dulu.', true);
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
    if (!url) return tgMsg('URL tidak ditemukan di cURL.', true);
    $('#tgCu').value = url; $('#tgCm').value = met === 'POST' ? 'POST' : 'GET'; $('#tgCb2').value = body; $('#tgCkm').value = km; $('#tgCkey').value = key; tgTipe();
    tgMsg('Form terisi dari cURL. Ganti kata contoh dengan {q}, beri nama perintah, lalu simpan.');
  };
  $('#tgCmdSave').onclick = async () => {
    try {
      const api = $('#tgCt').value === 'api';
      const r = api
        ? await rpc('tg_owner_cmd_api_simpan', { p_nama: $('#tgCn').value, p_ket: $('#tgCk').value, p_url: $('#tgCu').value, p_metode: $('#tgCm').value, p_key_mode: $('#tgCkm').value, p_key: $('#tgCkey').value, p_body: $('#tgCb2').value, p_jalur: $('#tgCj').value })
        : await rpc('tg_owner_cmd_simpan', { p_nama: $('#tgCn').value, p_balasan: $('#tgCb').value, p_ket: $('#tgCk').value });
      if (r && r.error) return tgMsg(tgErr(r.error), true);
      tgForm(null); $('#tgFormBox').open = false; tgMsg('Perintah disimpan.'); tgPoll();
    } catch (e) { tgMsg(/PGRST202|404/.test(String(e.message)) ? 'Fungsi database belum diperbarui. Jalankan ulang telebot-setup.sql di Supabase.' : 'Gagal: ' + e.message, true); }
  };
  $('#tgCmds').onclick = async ev => {
    const ed = ev.target.closest('[data-edit]');
    if (ed) { const c = (TG.info.cmds || []).find(z => z.nama === ed.dataset.edit); if (c) { tgForm(c); $('#tgFormBox').open = true; $('#tgFormBox').scrollIntoView({ block: 'nearest' }); } return; }
    const b = ev.target.closest('[data-del]'); if (!b) return;
    if (!(await konfirm('Hapus perintah /' + b.dataset.del + '?'))) return;
    try { await rpc('tg_owner_cmd_hapus', { p_nama: b.dataset.del }); tgPoll(); } catch (e) { tgMsg('Gagal: ' + e.message, true); }
  };
  $('#tgLogClr').onclick = async () => { try { await rpc('tg_owner_log_hapus', {}); tgPoll(); } catch (e) { tgMsg('Gagal: ' + e.message, true); } };
}

/* ---------- isi dinamis ---------- */
function tgPaint() {
  const i = TG.info; if (!i) return;
  const age = i.hb_umur;
  const alive = age !== null && age !== undefined && age <= 45;
  let st = TG_STATE[i.state] || [i.state, 'off'];
  if (!i.token_set) st = ['Panel belum disambungkan', 'off'];
  else if (!alive) st = ['Bot tidak aktif (server panel belum jalan?)', 'off'];
  $('#tgSt').innerHTML = `<div class="wa-badge wa-${st[1]}"><i></i><b>${esc(st[0])}</b></div>
    <div class="wa-grid">
      <span>Bot</span><b>${esc(i.username || '-')}</b>
      <span>Nama</span><b>${esc(i.nama || '-')}</b>
      <span>Aktif</span><b>${alive ? esc(tgFmtUp(i.uptime_s)) : '-'}</b>
      <span>RAM</span><b>${alive && i.mem_mb ? i.mem_mb + ' MB' : '-'}</b>
      <span>Pesan masuk / keluar</span><b>${i.msg_in || 0} / ${i.msg_out || 0}</b>
      <span>Terakhir lapor</span><b>${age === null || age === undefined ? 'belum pernah' : age + ' detik lalu'}</b>
    </div>${i.versi && alive ? `<p class="hint">${esc(i.versi)}</p>` : ''}`;

  const needSetup = !i.token_set || !alive;
  $('#tgSetup').hidden = !needSetup && !TG.newTok;
  tgSetupPaint(i);

  $('#tgConn').hidden = !i.token_set || !alive;
  const jalan = i.state === 'online' || i.state === 'connecting';
  $('#tgStart').hidden = jalan;
  $('#tgStop').hidden = !jalan;
  $('#tgRestart').hidden = !jalan && i.state !== 'token_salah';

  const L = $('#tgLast');
  L.innerHTML = (i.antri && i.antri.length) ? '<p class="hint"><b>Perintah terakhir</b></p><ul class="wa-q">' + i.antri.map(a =>
    `<li class="wa-q-${esc(a.status)}"><span>${esc(a.aksi)}</span><em>${esc(a.status)}</em>${a.hasil ? `<small>${esc(a.hasil)}</small>` : ''}</li>`).join('') + '</ul>' : '';

  const cm = i.cmds || [];
  $('#tgCnt').textContent = `(${cm.length})`;
  $('#tgCmds').innerHTML = cm.length ? cm.map(c =>
    `<div class="wa-cmd"><div><b>/${esc(c.nama)}</b>${c.keterangan ? ` <small>${esc(c.keterangan)}</small>` : ''}<p>${c.url ? esc(c.metode) + ' ' + esc(c.url) + (c.ada_key ? ' · key ' + esc(c.key_samar) : '') : esc(c.balasan)}</p></div>
     <div class="row wa-row"><button type="button" class="mini" data-edit="${esc(c.nama)}">Ubah</button><button type="button" class="mini danger" data-del="${esc(c.nama)}">Hapus</button></div></div>`).join('')
    : '<p class="note">Belum ada perintah buatan.</p>';

  const lg = $('#tgLog'), stick = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30;
  lg.textContent = (i.log && i.log.length) ? i.log.map(x => `${tgJam(x.waktu)} [${x.l}] ${x.t}`).join('\n') : 'Belum ada log.';
  if (stick) lg.scrollTop = lg.scrollHeight;
}

function tgEnv(tok) { return `SUPABASE_URL=${cfg.SUPABASE_URL}\nSUPABASE_KEY=${cfg.SUPABASE_ANON_KEY}\nTELE_SYNC_TOKEN=${tok}\nTELEGRAM_BOT_TOKEN=`; }
function tgSetupPaint(i) {
  const b = $('#tgSetupBody'); if (!b) return;
  const key = (i.token_set ? 1 : 0) + '|' + TG.newTok;
  if (b.dataset.k === key && b.dataset.k !== undefined) return;
  b.dataset.k = key;
  const tokHtml = TG.newTok ? `<p class="hint"><b>Token sinkron baru dibuat.</b> Tempel isi ini ke file <code>tele-bot/.env</code> di panel, lalu isi baris <code>TELEGRAM_BOT_TOKEN=</code> dengan token dari @BotFather (token BotFather tidak pernah dikirim ke website). Token sinkron hanya tampil sekali di sini (hilang kalau halaman ditutup).</p>
      <pre class="wa-log" id="tgEnv" tabindex="0">${esc(tgEnv(TG.newTok))}</pre><button type="button" class="mini" id="tgCopy">Salin isi .env</button>` : '';
  b.innerHTML = `<p class="hint">${i.token_set ? 'Token sinkron sudah dibuat. Kalau bot di panel tidak melapor, cek file <code>tele-bot/.env</code> dan pastikan server panel menyala.' : 'Belum ada token sinkron. Bot di panel memakainya untuk bicara dengan database (terpisah dari token BotFather).'}</p>
    ${tokHtml}<button type="button" class="btn${i.token_set ? ' ghost' : ''}" id="tgTokBtn">${i.token_set ? 'Buat token sinkron baru (token lama mati)' : 'Buat token sinkron'}</button>`;
  $('#tgTokBtn').onclick = async () => {
    if (i.token_set && !(await konfirm('Token lama langsung tidak berlaku. Bot di panel harus diberi token baru. Lanjut?'))) return;
    try {
      const r = await rpc('tg_owner_token', {});
      if (r && r.error) return tgMsg(tgErr(r.error), true);
      TG.newTok = r.token; tgMsg('Token dibuat.'); tgPoll();
    } catch (e) { tgMsg('Gagal: ' + e.message, true); }
  };
  const cp = $('#tgCopy');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(tgEnv(TG.newTok)); tgMsg('Isi .env disalin.'); } catch (e) { const t = $('#tgEnv'); if (t) { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } tgMsg('Salin manual: isi sudah dipilih.'); } };
}

if (location.hash === '#tele-owner' && typeof route === 'function') route();
