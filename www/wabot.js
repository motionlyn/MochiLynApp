/* BOT WA (Kuroko) - menu D (#wabot, juga #wabot-owner): untuk Editor ke atas (Editor, Admin, SubOwner, Owner).
   v214: role EDITOR dibatasi: hanya menambah perintah + mengubah / menghapus perintah buatannya sendiri (wabot-editor-setup.sql). Admin ke atas tetap penuh.
   Tombol "!" di kepala halaman = daftar credit (pihak ketiga + pembuat kode) dan Website © MochiLyn 2026.
   Mengontrol bot WhatsApp Kuroko yang jalan di panel Pterodactyl (folder kuroko-bot/) lewat Supabase (wabot-setup.sql): status, kode pairing / QR, restart,
   pengaturan, log. Semua RPC dicek wa_boleh() di server (Owner, atau sesi chat dengan role Editor ke atas); halaman ini hanya tampilan.
   Memakai: app, esc, $, cfg, rpc, chat, myRank (app.js), makeQrSvg (qr.js). */
const waOk = () => myRank() >= 2;
const wrpc = (fn, body) => rpc(fn, Object.assign({ p_ct: (typeof chat !== 'undefined' && chat) ? chat.token : null }, body || {}));
'use strict';

const WA = { tok: 0, info: null, built: false, newTok: '', msgT: 0 };
const WA_STATE = {
  online: ['Online', 'ok'], connecting: ['Menyambung…', 'wait'], qr: ['Menunggu scan QR', 'wait'], pairing: ['Menunggu kode pairing dimasukkan', 'wait'],
  belum_login: ['Belum login WhatsApp', 'off'], berhenti: ['Dimatikan dari website', 'off'], offline: ['Offline', 'off']
};
const WA_ERR = {
  bukan_owner: 'Khusus Editor ke atas. Login dulu (tombol Chat atau Owner).', token_belum_dibuat: 'Buat token bot dulu (bagian "Sambungkan panel").', antrean_penuh: 'Antrean perintah penuh, tunggu bot memprosesnya.',
  nomor_tidak_valid: 'Nomor tidak valid (8-15 angka, boleh 08xx atau 628xx).', teks_tidak_valid: 'Teks kosong atau lebih dari 1000 karakter.', prefix_tidak_valid: 'Prefix 1-3 karakter tanpa spasi.',
  nama_tidak_valid: 'Nama tidak valid.', nama_dicadangkan: 'Nama itu sudah dipakai perintah bawaan (menu, ping, info, owner).', balasan_tidak_valid: 'Balasan kosong atau lebih dari 1000 karakter.', penuh: 'Penuh.', url_tidak_valid: 'URL harus diawali http:// atau https:// dan tanpa spasi.', metode_tidak_valid: 'Metode harus GET atau POST.', key_mode_tidak_valid: 'Penempatan API key tidak valid.', isian_terlalu_panjang: 'Ada isian yang terlalu panjang.',
  butuh_admin: 'Khusus Admin ke atas. Role Editor hanya bisa menambah perintah dan menghapus perintah buatannya sendiri.', bukan_pembuat: 'Perintah itu dibuat orang lain. Editor hanya bisa mengubah atau menghapus perintah buatannya sendiri.'
};
const waErr = e => WA_ERR[e] || ('Gagal: ' + e);
const waFmtUp = s => { s = +s || 0; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + ' hr ' : '') + (h ? h + ' jam ' : '') + m + ' mnt'; };
const waJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };

function waMsg(t, bad) {
  const el = $('#waMsg'); if (!el) return;
  el.textContent = t; el.className = bad ? 'err' : 'hint';
  clearTimeout(WA.msgT); if (t) WA.msgT = setTimeout(() => { const e = $('#waMsg'); if (e) e.textContent = ''; }, 8000);
}

function viewWaBot() {
  document.title = 'Bot WA – MochiLyn';
  WA.tok++; WA.built = false; WA.info = null; WA.basiN = 0; WA.hidup = undefined;
  if (!waOk()) {
    app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Bot WA</h2><p>Menu ini khusus <b>Editor ke atas</b> (Editor, Admin, SubOwner, Owner). Login lewat tombol <b>Chat</b> dengan akun yang rolenya Editor ke atas, atau tombol <b>Owner</b>.</p></section>';
    return;
  }
  app.innerHTML = '<a class="back" href="#">Menu utama</a><div class="wa-head"><h1>Bot WhatsApp (Kuroko)</h1><button type="button" class="wa-info" id="waInfoBtn" aria-label="Credit" title="Credit">!</button></div><p class="note" id="waLoad">Memuat…</p><div id="waBox"></div><p class="wa-foot">Website &copy; MochiLyn 2026</p>';
  $('#waInfoBtn').onclick = waCredit;
  waLoop(WA.tok);
}

async function waLoop(my) {
  if (my !== WA.tok || (location.hash !== '#wabot' && location.hash !== '#wabot-owner') || !waOk()) return;
  await waPoll();
  setTimeout(() => waLoop(my), document.hidden ? 10000 : 3000);
}

async function waPoll() {
  const my = WA.tok;
  try {
    const r = await wrpc('wa_owner_info', {});
    if (my !== WA.tok) return;
    if (r && r.error) { const l = $('#waLoad'); if (l) { l.hidden = false; l.textContent = r.error === 'bukan_owner' ? 'Khusus Editor ke atas, atau sesi habis. Login ulang.' : r.error; } return; }
    if (!r || typeof r !== 'object') throw new Error('balasan kosong');
    WA.info = r;
    if (!WA.built) waBuild();
    waPaint();
  } catch (e) {
    const l = $('#waLoad');
    const miss = /wa_owner_info|PGRST202|404/.test(String(e.message));
    if (l && !WA.built) { l.hidden = false; l.textContent = miss ? 'Fungsi database belum ada. Jalankan wabot-setup.sql di Supabase > SQL Editor.' : 'Gagal memuat: ' + e.message; }
    else if (WA.built) waMsg('Koneksi ke server terputus, mencoba lagi…', true);
  }
}

/* ---------- kerangka (dibuat sekali supaya kolom isian tidak hilang saat data diperbarui) ---------- */
function waBuild() {
  WA.built = true;
  const l = $('#waLoad'); if (l) l.hidden = true;
  $('#waBox').innerHTML = `
  <section class="notice wa-card" id="waSecSt"><div id="waSt"></div><p id="waMsg" class="hint" aria-live="polite"></p><div id="waLast"></div></section>

  <section class="notice wa-card" id="waSetup"><h2>Sambungkan panel</h2><div id="waSetupBody"></div></section>

  <section class="notice wa-card" id="waReset"><h2>Reset .env</h2>
    <p class="hint">Kalau <code>.env</code> hilang / salah, atau token bocor: reset mencabut token lama dan mengosongkan status bot di database. Pengaturan bot dan perintah buatan tetap aman. Sesudahnya tekan <b>Buat token bot</b> untuk dapat <code>.env</code> baru, tempel di panel, lalu <b>Restart</b> server panel. Login WhatsApp (folder <code>session</code> di panel) tidak ikut terhapus.</p>
    <button type="button" class="mini danger" id="waResetBtn">Reset .env</button>
  </section>

  <section class="notice wa-card" id="waConn"><h2>Hubungkan WhatsApp</h2>
    <div id="waLogin">
      <label class="fld">Nomor WhatsApp bot<input id="waNo" inputmode="tel" placeholder="08123456789 atau 628123456789" autocomplete="off"></label>
      <div class="row wa-row"><button type="button" class="btn" id="waPair">Kode pairing</button><button type="button" class="btn ghost" id="waQr">Pakai QR</button></div>
      <p class="hint">Kode pairing: di HP buka WhatsApp &gt; Perangkat tertaut &gt; Tautkan perangkat &gt; <i>Tautkan dengan nomor telepon</i>, lalu masukkan kode. QR: scan dari menu yang sama.</p>
    </div>
    <div id="waOut"></div>
    <div class="row wa-row" id="waCtl"><button type="button" class="mini" id="waStart">Nyalakan</button><button type="button" class="mini" id="waRestart">Restart</button><button type="button" class="mini" id="waStop">Matikan</button><button type="button" class="mini danger" id="waLogout">Logout / reset sesi</button></div>
  </section>

  <section class="notice wa-card" id="waSecCfg"><h2>Pengaturan bot</h2>
    <label class="fld">Prefix perintah<input id="waPre" maxlength="3" autocomplete="off"></label>
    <label class="fld">Nama bot<input id="waNama" maxlength="30" autocomplete="off"></label>
    <label class="fld">Nomor Owner (untuk mode khusus Owner dan .owner)<input id="waOwn" inputmode="tel" placeholder="628123456789" autocomplete="off"></label>
    <label class="wa-chk"><input type="checkbox" id="waHo"> Bot hanya membalas perintah dari Owner</label>
    <p class="hint">Pesan yang dikirim dari akun WhatsApp bot itu sendiri selalu dianggap Owner. Kalau nomor pengirim disembunyikan WhatsApp (ID LID), kenali Owner lewat akun bot sendiri.</p>
    <button type="button" class="btn" id="waCfgSave">Simpan pengaturan</button>
  </section>

  <section class="notice wa-card"><h2>Perintah buatan <span id="waCnt"></span></h2>
    <p class="hint">Tanpa batas jumlah. Semua perintah bawaan Kuroko tetap utuh: kalau nama perintah buatan sama dengan perintah Kuroko (misalnya menu, ping, play, sticker), yang jalan tetap perintah Kuroko dan perintah buatan diabaikan (bot menulis peringatan di log). Pakai nama lain. Ketik <code>.perintah</code> di WhatsApp untuk melihat daftar perintah buatan. Bot diperbarui otomatis, tidak perlu restart. Jenis perintah: balasan teks, atau panggil <b>REST API + API key</b>.</p>
    <div id="waCmds"></div>
    <details class="wa-card" id="waFormBox"><summary><b id="waFormTitle">+ Tambah perintah</b></summary>
      <label class="fld">Nama perintah (huruf/angka)<input id="waCn" maxlength="20" autocomplete="off" autocapitalize="none" placeholder="harga"></label>
      <label class="fld">Keterangan di .menu (opsional)<input id="waCk" maxlength="100" autocomplete="off"></label>
      <label class="fld">Jenis<select id="waCt"><option value="teks">Balasan teks</option><option value="api">REST API + API key</option></select></label>
      <div id="waTeksBox">
        <p class="hint">Di balasan boleh pakai {nama} (nama pengirim), {bot}, {arg} (teks setelah perintah).</p>
        <label class="fld">Balasan<textarea id="waCb" rows="3" maxlength="1000"></textarea></label>
      </div>
      <div id="waApiBox" hidden>
        <label class="fld">Tempel cURL (opsional, mengisi form di bawah)<textarea id="waCurl" rows="3" placeholder="curl -H 'x-api-key: KUNCI' 'https://api.contoh.com/ai?text=halo'"></textarea></label>
        <button type="button" class="mini" id="waCurlGo">Isi dari cURL</button>
        <label class="fld">URL REST API<input id="waCu" maxlength="1000" autocomplete="off" autocapitalize="none" placeholder="https://api.contoh.com/ai?text={q}"></label>
        <p class="hint"><code>{q}</code> = teks setelah perintah, <code>{nama}</code> = nama pengirim, <code>{apikey}</code> = API key (kalau key ditaruh di URL).</p>
        <label class="fld">Metode<select id="waCm"><option value="GET">GET</option><option value="POST">POST (body JSON)</option></select></label>
        <label class="fld">API key<input id="waCkey" type="password" maxlength="500" autocomplete="off" placeholder="kosong = tanpa key (atau pakai key lama saat mengubah)"></label>
        <label class="fld">Penempatan API key<select id="waCkm">
          <option value="url">Di URL (tulis {apikey} di URL)</option>
          <option value="query">Otomatis tambah ?apikey=KEY</option>
          <option value="xapikey">Header x-api-key</option>
          <option value="bearer">Header Authorization: Bearer</option></select></label>
        <label class="fld" id="waCbWrap">Body JSON (hanya POST, opsional)<textarea id="waCb2" rows="2" maxlength="2000" placeholder='{"prompt":"{q}"}'></textarea></label>
        <label class="fld">Jalur hasil (opsional)<input id="waCj" maxlength="120" autocomplete="off" autocapitalize="none" placeholder="result.video & result.audio"></label>
        <p class="hint">Jalur hasil = bagian JSON yang dikirim sebagai balasan, mis. <code>data.0.answer</code>. Kosong = dicari otomatis. Hasil link gambar / video / audio dikirim sebagai media. Untuk downloader yang mengembalikan banyak hasil, pisahkan jalur dengan <b>&amp;</b>, mis. <code>result.video &amp; result.audio &amp; result.thumbnail</code>: dikirim berurutan. Jalur kosong dan balasan memuat video + audio + thumbnail: ketiganya otomatis dikirim. API key hanya dibaca bot, di sini cuma tampil 3 huruf terakhir.</p>
      </div>
      <div class="row wa-row"><button type="button" class="btn" id="waCmdSave">Simpan perintah</button><button type="button" class="mini" id="waCmdClr">Kosongkan form</button></div>
    </details>
  </section>

  <section class="notice wa-card" id="waSecLog"><h2>Log bot</h2>
    <pre class="wa-log" id="waLog" tabindex="0"></pre>
    <button type="button" class="mini" id="waLogClr">Bersihkan log</button>
  </section>

  <details class="notice wa-card" id="waGuide"><summary><b>Panduan pasang Kuroko di Pterodactyl</b></summary>
    <ol class="wa-steps">
      <li>Jalankan <code>wabot-setup.sql</code> di Supabase (sekali; ulangi kalau ada versi baru).</li>
      <li>Di bagian "Sambungkan panel" di atas, tekan <b>Buat token bot</b> lalu salin isi <code>.env</code>-nya.</li>
      <li>Panel: server Node.js (image Node 20 atau lebih baru). Upload <b>semua isi folder <code>kuroko-bot</code></b>. Buat file <code>.env</code> (contoh: <code>.env.example</code>) dan tempel isi tadi.</li>
      <li>Startup file: <code>index.js</code>. Start server (pertama kali <code>npm install</code> agak lama, tunggu sampai log tampil di panel).</li>
      <li>Status di atas berubah jadi "Belum login WhatsApp". Isi nomor bot, tekan <b>Kode pairing</b>, masukkan kode di HP.</li>
      <li>Pengaturan yang dipakai Kuroko: Nama bot, Nomor Owner, Hanya Owner (nyala = mode self, mati = publik). Perintah: ketik <code>.menu</code> di WhatsApp.</li>
      <li>Ganti nomor DANA/GoPay di <code>kuroko-bot/settings.js</code> dengan milikmu (bawaannya milik pembuat script).</li>
    </ol>
  </details>`;

  $('#waResetBtn').onclick = async () => {
    if (!(await konfirm('Reset .env? Token lama langsung dicabut dan status bot dikosongkan. Bot di panel berhenti tersambung ke website sampai kamu memasang .env baru. Lanjut?'))) return;
    try {
      const r = await wrpc('wa_owner_reset_env', {});
      if (r && r.error) return waMsg(waErr(r.error), true);
      WA.newTok = ''; waMsg('.env direset. Tekan "Buat token bot" untuk .env baru, lalu restart server panel.'); waPoll();
    } catch (e) { waMsg(/PGRST202|404/.test(String(e.message)) ? 'Fungsi database belum ada. Jalankan wabot-reset-setup.sql di Supabase.' : 'Gagal: ' + e.message, true); }
  };

  const fire = (aksi, data, ok) => async () => {
    waMsg('Mengirim perintah…');
    try {
      const r = await wrpc('wa_owner_aksi', { p_aksi: aksi, p_data: data ? data() : {} });
      if (r && r.error) return waMsg(waErr(r.error), true);
      waMsg(ok || 'Perintah dikirim. Bot mengambilnya dalam beberapa detik.'); waPoll();
    } catch (e) { waMsg('Gagal: ' + e.message, true); }
  };
  $('#waOut').onclick = async e => {
    const bt = e.target.closest && e.target.closest('[data-salin]'); if (!bt) return;
    const kode = bt.dataset.salin || '';
    try { await navigator.clipboard.writeText(kode); bt.textContent = 'Tersalin ✓'; }
    catch (x) { const b = bt.parentNode.querySelector('b'); if (b) { const rg = document.createRange(); rg.selectNodeContents(b); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(rg); } bt.textContent = 'Kode dipilih, salin manual'; }
  };
  $('#waPair').onclick = fire('connect_pairing', () => ({ nomor: $('#waNo').value }), 'Meminta kode pairing ke WhatsApp…');
  $('#waQr').onclick = fire('connect_qr', null, 'Menyiapkan QR…');
  $('#waStart').onclick = fire('start');
  $('#waRestart').onclick = fire('restart');
  $('#waStop').onclick = fire('stop');
  $('#waLogout').onclick = async () => { if ((await konfirm('Logout bot dari WhatsApp? Sesi dihapus dan harus login ulang.'))) fire('logout')(); };

  const c = WA.info.cfg;
  $('#waPre').value = c.prefix; $('#waNama').value = c.nama_bot; $('#waOwn').value = c.owner_nomor || ''; $('#waHo').checked = !!c.hanya_owner;
  $('#waCfgSave').onclick = async () => {
    try {
      const r = await wrpc('wa_owner_cfg', { p_prefix: $('#waPre').value, p_nama: $('#waNama').value, p_hanya_owner: $('#waHo').checked, p_owner_nomor: $('#waOwn').value });
      waMsg(r && r.error ? waErr(r.error) : 'Pengaturan disimpan. Bot memakainya dalam beberapa detik.', !!(r && r.error));
    } catch (e) { waMsg('Gagal: ' + e.message, true); }
  };
  const waTipe = () => { const api = $('#waCt').value === 'api'; $('#waTeksBox').hidden = api; $('#waApiBox').hidden = !api; $('#waCbWrap').hidden = $('#waCm').value !== 'POST'; };
  $('#waCt').onchange = waTipe; $('#waCm').onchange = waTipe;
  const waForm = c => {
    $('#waFormTitle').textContent = c ? 'Ubah perintah .' + c.nama : '+ Tambah perintah';
    $('#waCn').value = c ? c.nama : ''; $('#waCn').readOnly = !!c; $('#waCk').value = c ? c.keterangan : '';
    const api = !!(c && c.url);
    $('#waCt').value = api ? 'api' : 'teks';
    $('#waCb').value = c && !api ? c.balasan : '';
    $('#waCu').value = api ? c.url : ''; $('#waCm').value = api ? c.metode : 'GET'; $('#waCkm').value = api ? c.key_mode : 'url';
    $('#waCkey').value = ''; $('#waCkey').placeholder = api && c.ada_key ? 'kosong = pakai key lama (' + c.key_samar + ')' : 'kosong = tanpa key';
    $('#waCb2').value = api ? c.body : ''; $('#waCj').value = api ? c.jalur : ''; $('#waCurl').value = '';
    waTipe();
  };
  waTipe();
  $('#waCmdClr').onclick = () => waForm(null);
  $('#waCurlGo').onclick = () => {
    const t = $('#waCurl').value.replace(/\\\r?\n/g, ' ').trim();
    if (!t) return waMsg('Tempel perintah cURL dulu.', true);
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
    if (!url) return waMsg('URL tidak ditemukan di cURL.', true);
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
    $('#waCu').value = url; $('#waCm').value = met === 'POST' ? 'POST' : 'GET'; $('#waCb2').value = body; $('#waCkm').value = km; $('#waCkey').value = key; waTipe();
    waMsg(ganti ? 'Form terisi dari cURL. Link contoh sudah diganti {q} dan API key dipisah. Beri nama perintah (mis. aio), lalu simpan.' : 'Form terisi dari cURL. Ganti kata contoh dengan {q}, beri nama perintah, lalu simpan.');
  };
  $('#waCmdSave').onclick = async () => {
    try {
      const api = $('#waCt').value === 'api';
      { const nm = String($('#waCn').value || '').trim().split(/\s+/)[0].replace(/[^A-Za-z0-9]/g, ''); if (nm) $('#waCn').value = nm; }
      const r = api
        ? await wrpc('wa_owner_cmd_api_simpan', { p_nama: $('#waCn').value, p_ket: $('#waCk').value, p_url: $('#waCu').value, p_metode: $('#waCm').value, p_key_mode: $('#waCkm').value, p_key: $('#waCkey').value, p_body: $('#waCb2').value, p_jalur: $('#waCj').value })
        : await wrpc('wa_owner_cmd_simpan', { p_nama: $('#waCn').value, p_balasan: $('#waCb').value, p_ket: $('#waCk').value });
      if (r && r.error) return waMsg(waErr(r.error), true);
      waForm(null); $('#waFormBox').open = false; waMsg('Perintah disimpan.'); waPoll();
    } catch (e) { waMsg(/PGRST202|404/.test(String(e.message)) ? 'Fungsi database belum diperbarui. Jalankan ulang wabot-setup.sql di Supabase.' : 'Gagal: ' + e.message, true); }
  };
  $('#waCmds').onclick = async ev => {
    const ed = ev.target.closest('[data-edit]');
    if (ed) { const c = (WA.info.cmds || []).find(z => z.nama === ed.dataset.edit); if (c) { waForm(c); $('#waFormBox').open = true; $('#waFormBox').scrollIntoView({ block: 'nearest' }); } return; }
    const b = ev.target.closest('[data-del]'); if (!b) return;
    if (!(await konfirm('Hapus perintah ' + b.dataset.del + '?'))) return;
    try { await wrpc('wa_owner_cmd_hapus', { p_nama: b.dataset.del }); waPoll(); } catch (e) { waMsg('Gagal: ' + e.message, true); }
  };
  $('#waLogClr').onclick = async () => { try { await wrpc('wa_owner_log_hapus', {}); waPoll(); } catch (e) { waMsg('Gagal: ' + e.message, true); } };
  if (WA.info.editor) {   // v214: Editor hanya perintah buatan. Server juga menolak aksi lain (wabot-editor-setup.sql).
    ['waSetup', 'waReset', 'waConn', 'waSecCfg', 'waSecLog', 'waGuide', 'waSt', 'waLast'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
    const m = $('#waMsg'); if (m) m.insertAdjacentHTML('beforebegin', '<h2>Role Editor</h2><p class="hint">Kamu bisa menambah perintah buatan, serta mengubah dan menghapus perintah yang kamu buat sendiri. Pengaturan bot, koneksi WhatsApp, dan log hanya untuk Admin ke atas.</p>');
  }
}

/* ---------- isi dinamis ---------- */
function waPaintCmds(i) {
  $('#waCnt').textContent = `(${(i.cmds || []).length})`;
  $('#waCmds').innerHTML = (i.cmds && i.cmds.length) ? i.cmds.map(c => {
    const isi = c.url ? esc(c.metode) + ' ' + esc(c.url) + (c.ada_key ? ' · key ' + esc(c.key_samar) : '') : esc(c.balasan);
    const aksi = c.milik ? `<div class="row wa-row"><button type="button" class="mini" data-edit="${esc(c.nama)}">Ubah</button><button type="button" class="mini danger" data-del="${esc(c.nama)}">Hapus</button></div>` : '';
    return `<div class="wa-cmd"><div><b>${esc(i.cfg.prefix)}${esc(c.nama)}</b>${c.keterangan ? ` <small>${esc(c.keterangan)}</small>` : ''}${c.pembuat ? ` <small class="wa-by">oleh ${esc(c.pembuat)}</small>` : ''}${isi ? `<p>${isi}</p>` : ''}</div>${aksi}</div>`;
  }).join('') : '<p class="note">Belum ada perintah buatan.</p>';
}

function waPaint() {
  const i = WA.info; if (!i) return;
  if (i.editor) { waPaintCmds(i); return; }
  const age = i.hb_umur;
  // v254: toleransi 90 dtk (bot melapor tiap ~10 dtk) + baru dianggap mati setelah 2 pembacaan basi berturut-turut, supaya satu lapor yang telat / jaringan lambat tidak membuat status berkedip Online/Offline
  const basi = age === null || age === undefined || age > 90; WA.basiN = basi ? (WA.basiN || 0) + 1 : 0;
  const alive = !basi || (WA.basiN < 2 && WA.hidup === true); WA.hidup = alive;
  let st = WA_STATE[i.state] || [i.state, 'off'];
  if (!i.token_set) st = ['Panel belum disambungkan', 'off'];
  else if (!alive) st = ['Bot tidak aktif (server panel belum jalan?)', 'off'];
  $('#waSt').innerHTML = `<div class="wa-badge wa-${st[1]}"><i></i><b>${esc(st[0])}</b></div>
    <div class="wa-grid">
      <span>Nomor</span><b>${esc(i.nomor || '-')}</b>
      <span>Nama</span><b>${esc(i.nama || '-')}</b>
      <span>Aktif</span><b>${alive ? esc(waFmtUp(i.uptime_s)) : '-'}</b>
      <span>RAM</span><b>${alive && i.mem_mb ? i.mem_mb + ' MB' : '-'}</b>
      <span>Pesan masuk / keluar</span><b>${i.msg_in || 0} / ${i.msg_out || 0}</b>
      <span>Terakhir lapor</span><b>${age === null || age === undefined ? 'belum pernah' : age + ' detik lalu'}</b>
    </div>${i.versi && alive ? `<p class="hint">${esc(i.versi)}</p>` : ''}`;

  const needSetup = !i.token_set || !alive;
  $('#waReset').hidden = !i.token_set;
  $('#waSetup').hidden = !needSetup && !WA.newTok;
  waSetupPaint(i);

  $('#waConn').hidden = !i.token_set || !alive;
  const bisaLogin = alive && ['belum_login', 'qr', 'pairing'].includes(i.state);
  $('#waLogin').hidden = !bisaLogin;
  $('#waCtl').hidden = !alive;   // v227: Logout / reset sesi selalu tersedia (sesi sisa yang tidak aktif bisa dibersihkan)
  $('#waStart').hidden = ['online', 'connecting', 'qr', 'pairing'].includes(i.state);   // v230: tetap ada saat Belum login (kalau HP sudah tertaut, Nyalakan langsung menyambung)
  $('#waStop').hidden = !(i.state === 'online' || i.state === 'connecting');
  $('#waRestart').hidden = ['belum_login', 'qr', 'pairing'].includes(i.state);

  let out = '';
  if (alive && i.state === 'pairing' && i.pairing) {
    out = `<div class="wa-code"><span>Kode pairing</span><b>${esc(i.pairing)}</b><button type="button" class="mini" data-salin="${esc(String(i.pairing).replace(/[^A-Za-z0-9]/g, ''))}">Salin kode</button><p class="hint">Masukkan di HP: WhatsApp &gt; Perangkat tertaut &gt; Tautkan dengan nomor telepon. Kode cepat kedaluwarsa (±1 menit) dan berganti sendiri; selalu pakai kode yang tampil sekarang.</p></div>`;
  } else if (alive && i.state === 'qr' && i.qr && window.makeQrSvg) {
    out = `<div class="qr-box">${makeQrSvg(i.qr, 240)}</div><p class="hint" style="text-align:center">Scan dari WhatsApp &gt; Perangkat tertaut &gt; Tautkan perangkat. QR berganti otomatis.</p>`;
  } else if (alive && (i.state === 'pairing' || i.state === 'qr')) {
    out = '<p class="note">Menunggu bot menyiapkan…</p>';
  }
  const o = $('#waOut'); if (o.innerHTML !== out) o.innerHTML = out;

  const L = $('#waLast');
  L.innerHTML = (i.antri && i.antri.length) ? '<p class="hint"><b>Perintah terakhir</b></p><ul class="wa-q">' + i.antri.map(a =>
    `<li class="wa-q-${esc(a.status)}"><span>${esc(a.aksi)}</span><em>${esc(a.status)}</em>${a.hasil ? `<small>${esc(a.hasil)}</small>` : ''}</li>`).join('') + '</ul>' : '';

  waPaintCmds(i);

  const lg = $('#waLog'), stick = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30;
  lg.textContent = (i.log && i.log.length) ? i.log.map(x => `${waJam(x.waktu)} [${x.l}] ${x.t}`).join('\n') : 'Belum ada log.';
  if (stick) lg.scrollTop = lg.scrollHeight;
}

function waEnv(tok) { return `SUPABASE_URL=${cfg.SUPABASE_URL}\nSUPABASE_KEY=${cfg.SUPABASE_ANON_KEY}\nWA_BOT_TOKEN=${tok}`; }
function waSetupPaint(i) {
  const b = $('#waSetupBody'); if (!b) return;
  const key = (i.token_set ? 1 : 0) + '|' + WA.newTok;
  if (b.dataset.k === key && b.dataset.k !== undefined) return;
  b.dataset.k = key;
  const tokHtml = WA.newTok ? `<p class="hint"><b>Token baru dibuat.</b> Tempel isi ini ke file <code>.env</code> di panel. Token hanya tampil sekali di sini (hilang kalau halaman ditutup).</p>
      <pre class="wa-log" id="waEnv" tabindex="0">${esc(waEnv(WA.newTok))}</pre><button type="button" class="mini" id="waCopy">Salin isi .env</button>` : '';
  b.innerHTML = `<p class="hint">${i.token_set ? 'Token sudah dibuat. Kalau bot di panel tidak melapor, cek file <code>.env</code> dan pastikan server panel menyala.' : 'Belum ada token. Bot di panel memakai token rahasia untuk bicara dengan database.'}</p>
    ${tokHtml}<button type="button" class="btn${i.token_set ? ' ghost' : ''}" id="waTokBtn">${i.token_set ? 'Buat token baru (token lama mati)' : 'Buat token bot'}</button>`;
  $('#waTokBtn').onclick = async () => {
    if (i.token_set && !(await konfirm('Token lama langsung tidak berlaku. Bot di panel harus diberi token baru. Lanjut?'))) return;
    try {
      const r = await wrpc('wa_owner_token', {});
      if (r && r.error) return waMsg(waErr(r.error), true);
      WA.newTok = r.token; waMsg('Token dibuat.'); waPoll();
    } catch (e) { waMsg('Gagal: ' + e.message, true); }
  };
  const cp = $('#waCopy');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(waEnv(WA.newTok)); waMsg('Isi .env disalin.'); } catch (e) { const t = $('#waEnv'); if (t) { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } waMsg('Salin manual: isi sudah dipilih.'); } };
}

/* ---------- credit (tombol "!") ---------- */
function waCredit() {
  const li = (n, t) => `<li><b>${n}</b>${t ? ' · ' + t : ''}</li>`;
  const d = dlg('waCreditDlg', `<div class="wa-cr">
    <div class="own-h"><h2 style="margin:0">Credit</h2><button type="button" class="chat-x" id="waCrX" aria-label="Tutup">×</button></div>
    <h3>Bot WhatsApp (Kuroko)</h3>
    <ul>${li('Kuroko 6.6.1', '© 2025 ZassOneMods / Zass Desuta, lisensi MIT. Dikembangkan NeoShiroko Labs Team (shirokode.web.id)')}
      ${li('Baileys (@whiskeysockets/baileys)', 'library WhatsApp Web untuk bot')}
      ${li('luna-lib (@ryuu-reinzz/luna-lib)', 'library bantu bot')}
      ${li('sharp', 'penggambar kartu QRIS di perintah .qpay')}
      ${li('Archivo Black', '© The Archivo Black Project Authors (Omnibus-Type), SIL OFL 1.1. Huruf kartu QRIS')}
      ${li('QRCode for JavaScript', '© 2009 Kazuhiko Arase, MIT. Generator kode QR')}</ul>
    <h3>Layanan pihak ketiga</h3>
    <ul>${li('Supabase', 'database dan jembatan website ke bot')}
      ${li('Pterodactyl', 'panel server tempat bot berjalan')}
      ${li('Dongtube dan NexaPayz', 'gateway QRIS')}
      ${li('iLoveIMG, EZRemove AI, unwatermark.ai, Catbox, Nimegami', 'layanan yang dipakai skrip Scrape JS')}</ul>
    <h3>Kode orang lain di website ini</h3>
    <ul>${li('XvnSynC', 'iLoveIMG Upscale, RemoveBG (EZRemove AI), Catbox Uploader. t.me/luyatiem · t.me/aboutvin7x')}
      ${li('JavraaSaturn', 'Unwatermark AI dan QR Tools (base JavraTools)')}
      ${li('Vamz Spectre (VamxAPI)', 'Nimegami Scraper')}</ul>
    <p class="hint">Hak cipta tiap kode dan layanan tetap milik pembuat aslinya. Nama pembuat tidak boleh dihapus.</p>
    <p class="wa-foot">Website &copy; MochiLyn 2026</p>
    <div class="row"><button type="button" class="btn ghost" id="waCrClose">Tutup</button></div></div>`);
  const x = () => d.close();
  $('#waCrX').onclick = x; $('#waCrClose').onclick = x;
}

if (location.hash === '#wabot-owner' && typeof route === 'function') route();
