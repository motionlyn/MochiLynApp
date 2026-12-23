/* BOT WA 2 (v150, Kuroko) - menu #wabot2: KHUSUS OWNER. Bot WhatsApp KEDUA, instance/server Pterodactyl terpisah dari Bot WA pertama
   (deploy ulang folder kuroko-bot/ di server lain, .env: WA_BOT_NS=wa2 + token sendiri). Dikontrol lewat Supabase (wabot2-setup.sql, semua fungsi wa2_*):
   status, kode pairing / QR, restart, pengaturan, log. Semua RPC dicek wa2_boleh() di server = HANYA Owner (login Owner). halaman ini hanya tampilan.
   Memakai: app, esc, $, cfg, rpc, isOwner (app.js), makeQrSvg (qr.js). */
const wa2Ok = () => isOwner();
const w2rpc = (fn, body) => rpc(fn, Object.assign({ p_ct: (typeof chat !== 'undefined' && chat) ? chat.token : null }, body || {}));
'use strict';

const WA2 = { tok: 0, info: null, built: false, newTok: '', msgT: 0 };
const WA2_STATE = {
  online: ['Online', 'ok'], connecting: ['Menyambung…', 'wait'], qr: ['Menunggu scan QR', 'wait'], pairing: ['Menunggu kode pairing dimasukkan', 'wait'],
  belum_login: ['Belum login WhatsApp', 'off'], berhenti: ['Dimatikan dari website', 'off'], offline: ['Offline', 'off']
};
const WA2_ERR = {
  bukan_owner: 'Khusus Owner. Login dulu (tombol Owner).', token_belum_dibuat: 'Buat token bot dulu (bagian "Sambungkan panel").', antrean_penuh: 'Antrean perintah penuh, tunggu bot memprosesnya.',
  nomor_tidak_valid: 'Nomor tidak valid (8-15 angka, boleh 08xx atau 628xx).', teks_tidak_valid: 'Teks kosong atau lebih dari 1000 karakter.', prefix_tidak_valid: 'Prefix 1-3 karakter tanpa spasi.',
  nama_tidak_valid: 'Nama tidak valid.', nama_dicadangkan: 'Nama itu sudah dipakai perintah bawaan (menu, ping, info, owner).', balasan_tidak_valid: 'Balasan kosong atau lebih dari 1000 karakter.', penuh: 'Penuh.', url_tidak_valid: 'URL harus diawali http:// atau https:// dan tanpa spasi.', metode_tidak_valid: 'Metode harus GET atau POST.', key_mode_tidak_valid: 'Penempatan API key tidak valid.', isian_terlalu_panjang: 'Ada isian yang terlalu panjang.'
};
const wa2Err = e => WA2_ERR[e] || ('Gagal: ' + e);
const wa2FmtUp = s => { s = +s || 0; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + ' hr ' : '') + (h ? h + ' jam ' : '') + m + ' mnt'; };
const wa2Jam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };

function wa2Msg(t, bad) {
  const el = $('#wa2Msg'); if (!el) return;
  el.textContent = t; el.className = bad ? 'err' : 'hint';
  clearTimeout(WA2.msgT); if (t) WA2.msgT = setTimeout(() => { const e = $('#wa2Msg'); if (e) e.textContent = ''; }, 8000);
}

function viewWaBot2() {
  document.title = 'Bot WA 2 – MochiLyn';
  WA2.tok++; WA2.built = false; WA2.info = null;
  if (!wa2Ok()) {
    app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Bot WA 2</h2><p>Menu ini khusus <b>Owner</b>. Login lewat tombol <b>Owner</b>.</p></section>';
    return;
  }
  app.innerHTML = '<a class="back" href="#">Menu utama</a><h1>Bot WhatsApp 2 (Kuroko)</h1><p class="note" id="wa2Load">Memuat…</p><div id="wa2Box"></div>';
  wa2Loop(WA2.tok);
}

async function wa2Loop(my) {
  if (my !== WA2.tok || location.hash !== '#wabot2' || !wa2Ok()) return;
  await wa2Poll();
  setTimeout(() => wa2Loop(my), document.hidden ? 10000 : 3000);
}

async function wa2Poll() {
  const my = WA2.tok;
  try {
    const r = await w2rpc('wa2_owner_info', {});
    if (my !== WA2.tok) return;
    if (r && r.error) { const l = $('#wa2Load'); if (l) { l.hidden = false; l.textContent = r.error === 'bukan_owner' ? 'Khusus Owner, atau sesi habis. Login ulang.' : r.error; } return; }
    if (!r || typeof r !== 'object') throw new Error('balasan kosong');
    WA2.info = r;
    if (!WA2.built) wa2Build();
    wa2Paint();
  } catch (e) {
    const l = $('#wa2Load');
    const miss = /wa2_owner_info|PGRST202|404/.test(String(e.message));
    if (l && !WA2.built) { l.hidden = false; l.textContent = miss ? 'Fungsi database belum ada. Jalankan wabot2-setup.sql di Supabase > SQL Editor.' : 'Gagal memuat: ' + e.message; }
    else if (WA2.built) wa2Msg('Koneksi ke server terputus, mencoba lagi…', true);
  }
}

/* ---------- kerangka (dibuat sekali supaya kolom isian tidak hilang saat data diperbarui) ---------- */
function wa2Build() {
  WA2.built = true;
  const l = $('#wa2Load'); if (l) l.hidden = true;
  $('#wa2Box').innerHTML = `
  <section class="notice wa-card"><div id="wa2St"></div><p id="wa2Msg" class="hint" aria-live="polite"></p><div id="wa2Last"></div></section>

  <section class="notice wa-card" id="wa2Setup"><h2>Sambungkan panel</h2><div id="wa2SetupBody"></div></section>

  <section class="notice wa-card" id="wa2Reset"><h2>Reset .env</h2>
    <p class="hint">Kalau <code>.env</code> hilang / salah, atau token bocor: reset mencabut token lama dan mengosongkan status bot di database. Pengaturan bot dan perintah buatan tetap aman. Sesudahnya tekan <b>Buat token bot</b> untuk dapat <code>.env</code> baru, tempel di panel, lalu <b>Restart</b> server panel. Login WhatsApp (folder <code>session</code> di panel) tidak ikut terhapus.</p>
    <button type="button" class="mini danger" id="wa2ResetBtn">Reset .env</button>
  </section>

  <section class="notice wa-card" id="wa2Conn"><h2>Hubungkan WhatsApp</h2>
    <div id="wa2Login">
      <label class="fld">Nomor WhatsApp bot<input id="wa2No" inputmode="tel" placeholder="08123456789 atau 628123456789" autocomplete="off"></label>
      <div class="row wa-row"><button type="button" class="btn" id="wa2Pair">Kode pairing</button><button type="button" class="btn ghost" id="wa2Qr">Pakai QR</button></div>
      <p class="hint">Kode pairing: di HP buka WhatsApp &gt; Perangkat tertaut &gt; Tautkan perangkat &gt; <i>Tautkan dengan nomor telepon</i>, lalu masukkan kode. QR: scan dari menu yang sama.</p>
    </div>
    <div id="wa2Out"></div>
    <div class="row wa-row" id="wa2Ctl"><button type="button" class="mini" id="wa2Start">Nyalakan</button><button type="button" class="mini" id="wa2Restart">Restart</button><button type="button" class="mini" id="wa2Stop">Matikan</button><button type="button" class="mini danger" id="wa2Logout">Logout / reset sesi</button></div>
  </section>

  <section class="notice wa-card"><h2>Pengaturan bot</h2>
    <label class="fld">Prefix perintah<input id="wa2Pre" maxlength="3" autocomplete="off"></label>
    <label class="fld">Nama bot<input id="wa2Nama" maxlength="30" autocomplete="off"></label>
    <label class="fld">Nomor Owner (untuk mode khusus Owner dan .owner)<input id="wa2Own" inputmode="tel" placeholder="628123456789" autocomplete="off"></label>
    <label class="wa-chk"><input type="checkbox" id="wa2Ho"> Bot hanya membalas perintah dari Owner</label>
    <p class="hint">Pesan yang dikirim dari akun WhatsApp bot itu sendiri selalu dianggap Owner. Kalau nomor pengirim disembunyikan WhatsApp (ID LID), kenali Owner lewat akun bot sendiri.</p>
    <button type="button" class="btn" id="wa2CfgSave">Simpan pengaturan</button>
  </section>

  <section class="notice wa-card"><h2>Perintah buatan <span id="wa2Cnt"></span></h2>
    <p class="hint">Tanpa batas jumlah. Semua perintah bawaan Kuroko tetap utuh: kalau nama perintah buatan sama dengan perintah Kuroko (misalnya menu, ping, play, sticker), yang jalan tetap perintah Kuroko dan perintah buatan diabaikan (bot menulis peringatan di log). Pakai nama lain. Ketik <code>.perintah</code> di WhatsApp untuk melihat daftar perintah buatan. Bot diperbarui otomatis, tidak perlu restart. Jenis perintah: balasan teks, atau panggil <b>REST API + API key</b>.</p>
    <div id="wa2Cmds"></div>
    <details class="wa-card" id="wa2FormBox"><summary><b id="wa2FormTitle">+ Tambah perintah</b></summary>
      <label class="fld">Nama perintah (huruf/angka)<input id="wa2Cn" maxlength="20" autocomplete="off" autocapitalize="none" placeholder="harga"></label>
      <label class="fld">Keterangan di .menu (opsional)<input id="wa2Ck" maxlength="100" autocomplete="off"></label>
      <label class="fld">Jenis<select id="wa2Ct"><option value="teks">Balasan teks</option><option value="api">REST API + API key</option></select></label>
      <div id="wa2TeksBox">
        <p class="hint">Di balasan boleh pakai {nama} (nama pengirim), {bot}, {arg} (teks setelah perintah).</p>
        <label class="fld">Balasan<textarea id="wa2Cb" rows="3" maxlength="1000"></textarea></label>
      </div>
      <div id="wa2ApiBox" hidden>
        <label class="fld">Tempel cURL (opsional, mengisi form di bawah)<textarea id="wa2Curl" rows="3" placeholder="curl -H 'x-api-key: KUNCI' 'https://api.contoh.com/ai?text=halo'"></textarea></label>
        <button type="button" class="mini" id="wa2CurlGo">Isi dari cURL</button>
        <label class="fld">URL REST API<input id="wa2Cu" maxlength="1000" autocomplete="off" autocapitalize="none" placeholder="https://api.contoh.com/ai?text={q}"></label>
        <p class="hint"><code>{q}</code> = teks setelah perintah, <code>{nama}</code> = nama pengirim, <code>{apikey}</code> = API key (kalau key ditaruh di URL).</p>
        <label class="fld">Metode<select id="wa2Cm"><option value="GET">GET</option><option value="POST">POST (body JSON)</option></select></label>
        <label class="fld">API key<input id="wa2Ckey" type="password" maxlength="500" autocomplete="off" placeholder="kosong = tanpa key (atau pakai key lama saat mengubah)"></label>
        <label class="fld">Penempatan API key<select id="wa2Ckm">
          <option value="url">Di URL (tulis {apikey} di URL)</option>
          <option value="query">Otomatis tambah ?apikey=KEY</option>
          <option value="xapikey">Header x-api-key</option>
          <option value="bearer">Header Authorization: Bearer</option></select></label>
        <label class="fld" id="wa2CbWrap">Body JSON (hanya POST, opsional)<textarea id="wa2Cb2" rows="2" maxlength="2000" placeholder='{"prompt":"{q}"}'></textarea></label>
        <label class="fld">Jalur hasil (opsional)<input id="wa2Cj" maxlength="120" autocomplete="off" autocapitalize="none" placeholder="result.video & result.audio"></label>
        <p class="hint">Jalur hasil = bagian JSON yang dikirim sebagai balasan, mis. <code>data.0.answer</code>. Kosong = dicari otomatis. Hasil link gambar / video / audio dikirim sebagai media. Untuk downloader yang mengembalikan banyak hasil, pisahkan jalur dengan <b>&amp;</b>, mis. <code>result.video &amp; result.audio &amp; result.thumbnail</code>: dikirim berurutan. Jalur kosong dan balasan memuat video + audio + thumbnail: ketiganya otomatis dikirim. API key hanya dibaca bot, di sini cuma tampil 3 huruf terakhir.</p>
      </div>
      <div class="row wa-row"><button type="button" class="btn" id="wa2CmdSave">Simpan perintah</button><button type="button" class="mini" id="wa2CmdClr">Kosongkan form</button></div>
    </details>
  </section>

  <section class="notice wa-card"><h2>Log bot</h2>
    <pre class="wa-log" id="wa2Log" tabindex="0"></pre>
    <button type="button" class="mini" id="wa2LogClr">Bersihkan log</button>
  </section>

  <details class="notice wa-card"><summary><b>Panduan pasang Kuroko di Pterodactyl</b></summary>
    <ol class="wa-steps">
      <li>Jalankan <code>wabot2-setup.sql</code> di Supabase (sekali; ulangi kalau ada versi baru). Berbeda dari <code>wabot-setup.sql</code> Bot WA pertama (tabel/fungsi wa2_*, khusus Owner).</li>
      <li>Di bagian "Sambungkan panel" di atas, tekan <b>Buat token bot</b> lalu salin isi <code>.env</code>-nya.</li>
      <li>Panel: buat server Node.js KEDUA yang TERPISAH dari Bot WA pertama (image Node 20 atau lebih baru). Upload <b>semua isi folder <code>kuroko-bot</code></b> yang sama ke server ini. Buat file <code>.env</code> (contoh: <code>.env.example</code>), tempel isi tadi, lalu tambahkan baris <code>WA_BOT_NS=wa2</code> supaya server ini memakai tabel/fungsi wa2_* (bukan punya Bot WA pertama).</li>
      <li>Startup file: <code>index.js</code>. Start server (pertama kali <code>npm install</code> agak lama, tunggu sampai log tampil di panel).</li>
      <li>Status di atas berubah jadi "Belum login WhatsApp". Isi nomor bot, tekan <b>Kode pairing</b>, masukkan kode di HP.</li>
      <li>Pengaturan yang dipakai Kuroko: Nama bot, Nomor Owner, Hanya Owner (nyala = mode self, mati = publik). Perintah: ketik <code>.menu</code> di WhatsApp.</li>
      <li>Ganti nomor DANA/GoPay di <code>kuroko-bot/settings.js</code> dengan milikmu (bawaannya milik pembuat script).</li>
    </ol>
  </details>`;

  $('#wa2ResetBtn').onclick = async () => {
    if (!(await konfirm('Reset .env? Token lama langsung dicabut dan status bot dikosongkan. Bot di panel berhenti tersambung ke website sampai kamu memasang .env baru. Lanjut?'))) return;
    try {
      const r = await w2rpc('wa2_owner_reset_env', {});
      if (r && r.error) return wa2Msg(wa2Err(r.error), true);
      WA2.newTok = ''; wa2Msg('.env direset. Tekan "Buat token bot" untuk .env baru, lalu restart server panel.'); wa2Poll();
    } catch (e) { wa2Msg(/PGRST202|404/.test(String(e.message)) ? 'Fungsi database belum ada. Jalankan wabot2-reset-setup.sql di Supabase.' : 'Gagal: ' + e.message, true); }
  };

  const fire = (aksi, data, ok) => async () => {
    wa2Msg('Mengirim perintah…');
    try {
      const r = await w2rpc('wa2_owner_aksi', { p_aksi: aksi, p_data: data ? data() : {} });
      if (r && r.error) return wa2Msg(wa2Err(r.error), true);
      wa2Msg(ok || 'Perintah dikirim. Bot mengambilnya dalam beberapa detik.'); wa2Poll();
    } catch (e) { wa2Msg('Gagal: ' + e.message, true); }
  };
  $('#wa2Out').onclick = async e => {
    const bt = e.target.closest && e.target.closest('[data-salin]'); if (!bt) return;
    const kode = bt.dataset.salin || '';
    try { await navigator.clipboard.writeText(kode); bt.textContent = 'Tersalin ✓'; }
    catch (x) { const b = bt.parentNode.querySelector('b'); if (b) { const rg = document.createRange(); rg.selectNodeContents(b); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); } bt.textContent = 'Kode dipilih, salin manual'; }
  };
  $('#wa2Pair').onclick = fire('connect_pairing', () => ({ nomor: $('#wa2No').value }), 'Meminta kode pairing ke WhatsApp…');
  $('#wa2Qr').onclick = fire('connect_qr', null, 'Menyiapkan QR…');
  $('#wa2Start').onclick = fire('start');
  $('#wa2Restart').onclick = fire('restart');
  $('#wa2Stop').onclick = fire('stop');
  $('#wa2Logout').onclick = async () => { if ((await konfirm('Logout bot dari WhatsApp? Sesi dihapus dan harus login ulang.'))) fire('logout')(); };

  const c = WA2.info.cfg;
  $('#wa2Pre').value = c.prefix; $('#wa2Nama').value = c.nama_bot; $('#wa2Own').value = c.owner_nomor || ''; $('#wa2Ho').checked = !!c.hanya_owner;
  $('#wa2CfgSave').onclick = async () => {
    try {
      const r = await w2rpc('wa2_owner_cfg', { p_prefix: $('#wa2Pre').value, p_nama: $('#wa2Nama').value, p_hanya_owner: $('#wa2Ho').checked, p_owner_nomor: $('#wa2Own').value });
      wa2Msg(r && r.error ? wa2Err(r.error) : 'Pengaturan disimpan. Bot memakainya dalam beberapa detik.', !!(r && r.error));
    } catch (e) { wa2Msg('Gagal: ' + e.message, true); }
  };
  const wa2Tipe = () => { const api = $('#wa2Ct').value === 'api'; $('#wa2TeksBox').hidden = api; $('#wa2ApiBox').hidden = !api; $('#wa2CbWrap').hidden = $('#wa2Cm').value !== 'POST'; };
  $('#wa2Ct').onchange = wa2Tipe; $('#wa2Cm').onchange = wa2Tipe;
  const wa2Form = c => {
    $('#wa2FormTitle').textContent = c ? 'Ubah perintah .' + c.nama : '+ Tambah perintah';
    $('#wa2Cn').value = c ? c.nama : ''; $('#wa2Cn').readOnly = !!c; $('#wa2Ck').value = c ? c.keterangan : '';
    const api = !!(c && c.url);
    $('#wa2Ct').value = api ? 'api' : 'teks';
    $('#wa2Cb').value = c && !api ? c.balasan : '';
    $('#wa2Cu').value = api ? c.url : ''; $('#wa2Cm').value = api ? c.metode : 'GET'; $('#wa2Ckm').value = api ? c.key_mode : 'url';
    $('#wa2Ckey').value = ''; $('#wa2Ckey').placeholder = api && c.ada_key ? 'kosong = pakai key lama (' + c.key_samar + ')' : 'kosong = tanpa key';
    $('#wa2Cb2').value = api ? c.body : ''; $('#wa2Cj').value = api ? c.jalur : ''; $('#wa2Curl').value = '';
    wa2Tipe();
  };
  wa2Tipe();
  $('#wa2CmdClr').onclick = () => wa2Form(null);
  $('#wa2CurlGo').onclick = () => {
    const t = $('#wa2Curl').value.replace(/\\\r?\n/g, ' ').trim();
    if (!t) return wa2Msg('Tempel perintah cURL dulu.', true);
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
    if (!url) return wa2Msg('URL tidak ditemukan di cURL.', true);
    // v113: rapikan otomatis: parameter apikey dipindah ke kolom API key, parameter berisi link contoh diganti {q}
    let ganti = false;
    const qi = url.indexOf('?');
    if (qi > 0) {
      const dasar = url.slice(0, qi), sisa = [];
      for (const kv of url.slice(qi + 1).split('&')) {
        if (!kv) continue;
        const eq = kv.indexOf('='), nm = (eq < 0 ? kv : kv.slice(0, eq)), val = eq < 0 ? '' : kv.slice(eq + 1);
        if (/^(apikey|api_key|key)$/i.test(nm) && val) { if (!key) { key = decodeURIComponent(val); km = 'query'; } continue; }
        if (/^https?(:|%3a)/i.test(val)) { sisa.push(nm + '={q}'); ganti = true; continue; }
        sisa.push(kv);
      }
      url = dasar + (sisa.length ? '?' + sisa.join('&') : '');
    }
    $('#wa2Cu').value = url; $('#wa2Cm').value = met === 'POST' ? 'POST' : 'GET'; $('#wa2Cb2').value = body; $('#wa2Ckm').value = km; $('#wa2Ckey').value = key; wa2Tipe();
    wa2Msg(ganti ? 'Form terisi dari cURL. Link contoh sudah diganti {q} dan API key dipisah. Beri nama perintah (mis. aio), lalu simpan.' : 'Form terisi dari cURL. Ganti kata contoh dengan {q}, beri nama perintah, lalu simpan.');
  };
  $('#wa2CmdSave').onclick = async () => {
    try {
      const api = $('#wa2Ct').value === 'api';
      { const nm = String($('#wa2Cn').value || '').trim().split(/\s+/)[0].replace(/[^A-Za-z0-9]/g, ''); if (nm) $('#wa2Cn').value = nm; }
      const r = api
        ? await w2rpc('wa2_owner_cmd_api_simpan', { p_nama: $('#wa2Cn').value, p_ket: $('#wa2Ck').value, p_url: $('#wa2Cu').value, p_metode: $('#wa2Cm').value, p_key_mode: $('#wa2Ckm').value, p_key: $('#wa2Ckey').value, p_body: $('#wa2Cb2').value, p_jalur: $('#wa2Cj').value })
        : await w2rpc('wa2_owner_cmd_simpan', { p_nama: $('#wa2Cn').value, p_balasan: $('#wa2Cb').value, p_ket: $('#wa2Ck').value });
      if (r && r.error) return wa2Msg(wa2Err(r.error), true);
      wa2Form(null); $('#wa2FormBox').open = false; wa2Msg('Perintah disimpan.'); wa2Poll();
    } catch (e) { wa2Msg(/PGRST202|404/.test(String(e.message)) ? 'Fungsi database belum diperbarui. Jalankan ulang wabot2-setup.sql di Supabase.' : 'Gagal: ' + e.message, true); }
  };
  $('#wa2Cmds').onclick = async ev => {
    const ed = ev.target.closest('[data-edit]');
    if (ed) { const c = (WA2.info.cmds || []).find(z => z.nama === ed.dataset.edit); if (c) { wa2Form(c); $('#wa2FormBox').open = true; $('#wa2FormBox').scrollIntoView({ block: 'nearest' }); } return; }
    const b = ev.target.closest('[data-del]'); if (!b) return;
    if (!(await konfirm('Hapus perintah ' + b.dataset.del + '?'))) return;
    try { await w2rpc('wa2_owner_cmd_hapus', { p_nama: b.dataset.del }); wa2Poll(); } catch (e) { wa2Msg('Gagal: ' + e.message, true); }
  };
  $('#wa2LogClr').onclick = async () => { try { await w2rpc('wa2_owner_log_hapus', {}); wa2Poll(); } catch (e) { wa2Msg('Gagal: ' + e.message, true); } };
}

/* ---------- isi dinamis ---------- */
function wa2Paint() {
  const i = WA2.info; if (!i) return;
  const age = i.hb_umur;
  // v254: lihat catatan di wabot.js (toleransi 90 dtk + 2 pembacaan basi berturut-turut)
  const basi = age === null || age === undefined || age > 90; WA2.basiN = basi ? (WA2.basiN || 0) + 1 : 0;
  const alive = !basi || (WA2.basiN < 2 && WA2.hidup === true); WA2.hidup = alive;
  let st = WA2_STATE[i.state] || [i.state, 'off'];
  if (!i.token_set) st = ['Panel belum disambungkan', 'off'];
  else if (!alive) st = ['Bot tidak aktif (server panel belum jalan?)', 'off'];
  $('#wa2St').innerHTML = `<div class="wa-badge wa-${st[1]}"><i></i><b>${esc(st[0])}</b></div>
    <div class="wa-grid">
      <span>Nomor</span><b>${esc(i.nomor || '-')}</b>
      <span>Nama</span><b>${esc(i.nama || '-')}</b>
      <span>Aktif</span><b>${alive ? esc(wa2FmtUp(i.uptime_s)) : '-'}</b>
      <span>RAM</span><b>${alive && i.mem_mb ? i.mem_mb + ' MB' : '-'}</b>
      <span>Pesan masuk / keluar</span><b>${i.msg_in || 0} / ${i.msg_out || 0}</b>
      <span>Terakhir lapor</span><b>${age === null || age === undefined ? 'belum pernah' : age + ' detik lalu'}</b>
    </div>${i.versi && alive ? `<p class="hint">${esc(i.versi)}</p>` : ''}`;

  const needSetup = !i.token_set || !alive;
  $('#wa2Reset').hidden = !i.token_set;
  $('#wa2Setup').hidden = !needSetup && !WA2.newTok;
  wa2SetupPaint(i);

  $('#wa2Conn').hidden = !i.token_set || !alive;
  const bisaLogin = alive && ['belum_login', 'qr', 'pairing'].includes(i.state);
  $('#wa2Login').hidden = !bisaLogin;
  $('#wa2Ctl').hidden = !alive;   // v227: Logout / reset sesi selalu tersedia (sesi sisa yang tidak aktif bisa dibersihkan)
  $('#wa2Start').hidden = ['online', 'connecting', 'qr', 'pairing'].includes(i.state);   // v230: tetap ada saat Belum login (kalau HP sudah tertaut, Nyalakan langsung menyambung)
  $('#wa2Stop').hidden = !(i.state === 'online' || i.state === 'connecting');
  $('#wa2Restart').hidden = ['belum_login', 'qr', 'pairing'].includes(i.state);

  let out = '';
  if (alive && i.state === 'pairing' && i.pairing) {
    out = `<div class="wa-code"><span>Kode pairing</span><b>${esc(i.pairing)}</b><button type="button" class="mini" data-salin="${esc(String(i.pairing).replace(/[^A-Za-z0-9]/g, ''))}">Salin kode</button><p class="hint">Masukkan di HP: WhatsApp &gt; Perangkat tertaut &gt; Tautkan dengan nomor telepon. Kode cepat kedaluwarsa (±1 menit) dan berganti sendiri; selalu pakai kode yang tampil sekarang.</p></div>`;
  } else if (alive && i.state === 'qr' && i.qr && window.makeQrSvg) {
    out = `<div class="qr-box">${makeQrSvg(i.qr, 240)}</div><p class="hint" style="text-align:center">Scan dari WhatsApp &gt; Perangkat tertaut &gt; Tautkan perangkat. QR berganti otomatis.</p>`;
  } else if (alive && (i.state === 'pairing' || i.state === 'qr')) {
    out = '<p class="note">Menunggu bot menyiapkan…</p>';
  }
  const o = $('#wa2Out'); if (o.innerHTML !== out) o.innerHTML = out;

  const L = $('#wa2Last');
  L.innerHTML = (i.antri && i.antri.length) ? '<p class="hint"><b>Perintah terakhir</b></p><ul class="wa-q">' + i.antri.map(a =>
    `<li class="wa-q-${esc(a.status)}"><span>${esc(a.aksi)}</span><em>${esc(a.status)}</em>${a.hasil ? `<small>${esc(a.hasil)}</small>` : ''}</li>`).join('') + '</ul>' : '';

  $('#wa2Cnt').textContent = `(${(i.cmds || []).length})`;
  $('#wa2Cmds').innerHTML = (i.cmds && i.cmds.length) ? i.cmds.map(c =>
    `<div class="wa-cmd"><div><b>${esc(i.cfg.prefix)}${esc(c.nama)}</b>${c.keterangan ? ` <small>${esc(c.keterangan)}</small>` : ''}<p>${c.url ? esc(c.metode) + ' ' + esc(c.url) + (c.ada_key ? ' · key ' + esc(c.key_samar) : '') : esc(c.balasan)}</p></div><div class="row wa-row"><button type="button" class="mini" data-edit="${esc(c.nama)}">Ubah</button><button type="button" class="mini danger" data-del="${esc(c.nama)}">Hapus</button></div></div>`).join('')
    : '<p class="note">Belum ada perintah buatan.</p>';

  const lg = $('#wa2Log'), stick = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30;
  lg.textContent = (i.log && i.log.length) ? i.log.map(x => `${wa2Jam(x.waktu)} [${x.l}] ${x.t}`).join('\n') : 'Belum ada log.';
  if (stick) lg.scrollTop = lg.scrollHeight;
}

function wa2Env(tok) { return `SUPABASE_URL=${cfg.SUPABASE_URL}\nSUPABASE_KEY=${cfg.SUPABASE_ANON_KEY}\nWA_BOT_TOKEN=${tok}`; }
function wa2SetupPaint(i) {
  const b = $('#wa2SetupBody'); if (!b) return;
  const key = (i.token_set ? 1 : 0) + '|' + WA2.newTok;
  if (b.dataset.k === key && b.dataset.k !== undefined) return;
  b.dataset.k = key;
  const tokHtml = WA2.newTok ? `<p class="hint"><b>Token baru dibuat.</b> Tempel isi ini ke file <code>.env</code> di panel. Token hanya tampil sekali di sini (hilang kalau halaman ditutup).</p>
      <pre class="wa-log" id="wa2Env" tabindex="0">${esc(wa2Env(WA2.newTok))}</pre><button type="button" class="mini" id="wa2Copy">Salin isi .env</button>` : '';
  b.innerHTML = `<p class="hint">${i.token_set ? 'Token sudah dibuat. Kalau bot di panel tidak melapor, cek file <code>.env</code> dan pastikan server panel menyala.' : 'Belum ada token. Bot di panel memakai token rahasia untuk bicara dengan database.'}</p>
    ${tokHtml}<button type="button" class="btn${i.token_set ? ' ghost' : ''}" id="wa2TokBtn">${i.token_set ? 'Buat token baru (token lama mati)' : 'Buat token bot'}</button>`;
  $('#wa2TokBtn').onclick = async () => {
    if (i.token_set && !(await konfirm('Token lama langsung tidak berlaku. Bot di panel harus diberi token baru. Lanjut?'))) return;
    try {
      const r = await w2rpc('wa2_owner_token', {});
      if (r && r.error) return wa2Msg(wa2Err(r.error), true);
      WA2.newTok = r.token; wa2Msg('Token dibuat.'); wa2Poll();
    } catch (e) { wa2Msg('Gagal: ' + e.message, true); }
  };
  const cp = $('#wa2Copy');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(wa2Env(WA2.newTok)); wa2Msg('Isi .env disalin.'); } catch (e) { const t = $('#wa2Env'); if (t) { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } wa2Msg('Salin manual: isi sudah dipilih.'); } };
}


