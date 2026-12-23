/* BOT TIKTOK (v88): halaman #tiktok, KHUSUS OWNER. Mengontrol bot TikTok di panel (folder tiktok-bot/) lewat Supabase (tiktok-setup.sql):
   status, akun (cookie sesi), Live (hubungkan, feed chat, kirim chat), kirim DM, kirim komentar, balasan otomatis, log. Semua RPC dicek chat_is_owner() di server.
   Memakai: app, esc, $, rpc, isOwner (app.js). */
'use strict';

const TT = { tok: 0, built: false, msgT: 0, info: null };
const TT_ERR = { bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', token_belum_dibuat: 'Buat token bot dulu (bagian "Sambungkan panel").', antrean_penuh: 'Antrean penuh, tunggu bot memprosesnya.',
  teks_tidak_valid: 'Teks kosong atau lebih dari 500 karakter.', username_tidak_valid: 'Username TikTok tidak valid (huruf, angka, titik, garis bawah).', link_tidak_valid: 'Link harus diawali https://www.tiktok.com/ atau https://vt.tiktok.com/', isian_terlalu_panjang: 'Isian terlalu panjang.' };
const ttErr = e => TT_ERR[e] || ('Gagal: ' + e);
const ttSt = { online: 'Online', menyambung: 'Menyambung…', belum_login: 'Belum ada cookie akun', berhenti: 'Dimatikan dari website', offline: 'Offline' };
const ttJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };

function ttMsg(t, bad) {
  const el = $('#ttMsg'); if (!el) return;
  el.textContent = t; el.className = bad ? 'err' : 'hint';
  clearTimeout(TT.msgT); if (t) TT.msgT = setTimeout(() => { const e = $('#ttMsg'); if (e) e.textContent = ''; }, 8000);
}

function viewTikTok() {
  document.title = 'Bot TikTok – MochiLyn';
  TT.tok++; TT.built = false; TT.info = null;
  if (!isOwner()) { app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Bot TikTok</h2><p>Menu ini khusus Owner. Login lewat tombol <b>Owner</b> di kanan atas, halaman ini terbuka otomatis setelah masuk.</p></section>'; return; }
  app.innerHTML = '<a class="back" href="#">Menu utama</a><h1>Bot TikTok</h1><p class="note" id="ttLoad">Memuat…</p><div id="ttBox"></div>';
  ttLoop(TT.tok);
}
async function ttLoop(my) {
  if (my !== TT.tok || location.hash !== '#tiktok' || !isOwner()) return;
  await ttPoll();
  setTimeout(() => ttLoop(my), document.hidden ? 10000 : 3000);
}
async function ttPoll() {
  const my = TT.tok;
  try {
    const r = await rpc('tt_owner_info', {});
    if (my !== TT.tok) return;
    if (r && r.error) { const l = $('#ttLoad'); if (l) { l.hidden = false; l.textContent = r.error === 'bukan_owner' ? 'Sesi Owner habis. Login ulang.' : r.error; } return; }
    TT.info = r; if (!TT.built) ttBuild(); ttPaint();
  } catch (e) {
    const l = $('#ttLoad'), miss = /tt_owner_info|PGRST202|404/.test(String(e.message));
    if (l && !TT.built) { l.hidden = false; l.textContent = miss ? 'Fungsi database belum ada. Jalankan tiktok-setup.sql di Supabase > SQL Editor.' : 'Gagal memuat: ' + e.message; }
    else if (TT.built) ttMsg('Koneksi terputus, mencoba lagi…', true);
  }
}

function ttBuild() {
  TT.built = true; const l = $('#ttLoad'); if (l) l.hidden = true;
  $('#ttBox').innerHTML = `
  <section class="notice wa-card"><div id="ttSt"></div><p id="ttMsg" class="hint" aria-live="polite"></p>
    <div class="row wa-row"><button type="button" class="mini" id="ttRestart">Restart bot</button><button type="button" class="mini" id="ttStop">Matikan</button></div></section>

  <section class="notice wa-card"><h2>Sambungkan panel</h2><div id="ttSetup"></div></section>

  <section class="notice wa-card"><h2>Akun TikTok & pengaturan</h2>
    <label class="fld">Cookie sesi TikTok<textarea id="ttCookie" rows="3" autocomplete="off" placeholder="sessionid=...; tt-target-idc=...; msToken=..."></textarea></label>
    <p class="hint" id="ttCookieInfo"></p>
    <label class="fld">Kunci Euler Stream (opsional, untuk kirim chat Live)<input id="ttSign" type="password" maxlength="200" autocomplete="off"></label>
    <label class="fld">Username Live yang dipantau<input id="ttLiveUser" maxlength="41" autocomplete="off" autocapitalize="none" placeholder="@username"></label>
    <label class="wa-chk"><input type="checkbox" id="ttAuto"> Balas otomatis perintah di chat Live (.ping, .menu, .halo)</label>
    <label class="fld">Balasan .halo<input id="ttBal" maxlength="300" autocomplete="off"></label>
    <div class="row wa-row"><button type="button" class="btn" id="ttSave">Simpan</button><button type="button" class="mini danger" id="ttDelAcc">Hapus cookie & kunci</button></div>
    <p class="hint">Cookie diambil dari browser yang sudah login TikTok (DevTools &gt; Application &gt; Cookies &gt; tiktok.com). Disimpan di database, tidak pernah ditampilkan lagi di website.</p>
  </section>

  <section class="notice wa-card"><h2>Live</h2>
    <p class="hint" id="ttLive"></p>
    <div class="row wa-row"><button type="button" class="btn" id="ttLiveOn">Hubungkan Live</button><button type="button" class="mini" id="ttLiveOff">Putuskan</button></div>
    <label class="fld">Kirim chat ke Live<input id="ttLiveTxt" maxlength="500" autocomplete="off"></label>
    <button type="button" class="btn" id="ttLiveSend">Kirim chat Live</button>
  </section>

  <section class="notice wa-card"><h2>Kirim DM</h2>
    <label class="fld">Username tujuan<input id="ttDmTo" maxlength="41" autocomplete="off" autocapitalize="none" placeholder="@username"></label>
    <label class="fld">Pesan<textarea id="ttDmTxt" rows="3" maxlength="500"></textarea></label>
    <button type="button" class="btn" id="ttDmSend">Kirim DM lewat bot</button>
  </section>

  <section class="notice wa-card"><h2>Kirim komentar</h2>
    <label class="fld">Link video TikTok<input id="ttCmTo" maxlength="300" autocomplete="off" autocapitalize="none" placeholder="https://www.tiktok.com/@user/video/123..."></label>
    <label class="fld">Komentar<textarea id="ttCmTxt" rows="2" maxlength="500"></textarea></label>
    <button type="button" class="btn" id="ttCmSend">Kirim komentar lewat bot</button>
  </section>

  <section class="notice wa-card"><h2>Feed & log</h2><pre class="wa-log" id="ttLog" tabindex="0"></pre>
    <button type="button" class="mini" id="ttLogClr">Bersihkan log</button></section>

  <details class="notice wa-card"><summary><b>Panduan pasang di panel</b></summary>
    <ol class="wa-steps">
      <li>Jalankan <code>tiktok-setup.sql</code> di Supabase (sekali).</li>
      <li>Tekan <b>Buat token bot</b> di atas, salin isi <code>.env</code>-nya.</li>
      <li>Panel: server Node.js 20 baru. Upload isi folder <code>tiktok-bot</code>, buat <code>.env</code> dan tempel isinya. Startup file <code>index.js</code>, lalu Start.</li>
      <li>Isi cookie sesi di atas, Simpan. Untuk DM / komentar isi juga <code>CHROME_PATH</code> di <code>.env</code> (lihat README tiktok-bot).</li>
    </ol></details>`;

  const fire = (aksi, data, ok) => async () => {
    ttMsg('Mengirim perintah…');
    try {
      const r = await rpc('tt_owner_aksi', { p_aksi: aksi, p_data: data ? data() : {} });
      if (r && r.error) return ttMsg(ttErr(r.error), true);
      ttMsg(ok || 'Perintah dikirim. Bot mengambilnya dalam beberapa detik.'); ttPoll();
    } catch (e) { ttMsg('Gagal: ' + e.message, true); }
  };
  $('#ttRestart').onclick = fire('restart'); $('#ttStop').onclick = fire('stop');
  $('#ttLiveOn').onclick = fire('live_on', null, 'Menghubungkan ke Live…'); $('#ttLiveOff').onclick = fire('live_off');
  $('#ttLiveSend').onclick = async () => { await fire('live_kirim', () => ({ teks: $('#ttLiveTxt').value }), 'Chat Live diantrekan.')(); $('#ttLiveTxt').value = ''; };
  $('#ttDmSend').onclick = fire('dm', () => ({ tujuan: $('#ttDmTo').value, teks: $('#ttDmTxt').value }), 'DM diantrekan, bot mengirimnya sebentar lagi.');
  $('#ttCmSend').onclick = fire('komentar', () => ({ tujuan: $('#ttCmTo').value, teks: $('#ttCmTxt').value }), 'Komentar diantrekan.');

  const c = TT.info.cfg;
  $('#ttLiveUser').value = c.live_user ? '@' + c.live_user : ''; $('#ttAuto').checked = !!c.auto_balas; $('#ttBal').value = c.balasan;
  $('#ttSave').onclick = async () => {
    try {
      const r = await rpc('tt_owner_cfg', { p_cookie: $('#ttCookie').value, p_sign: $('#ttSign').value, p_live_user: $('#ttLiveUser').value, p_auto: $('#ttAuto').checked, p_balasan: $('#ttBal').value });
      if (r && r.error) return ttMsg(ttErr(r.error), true);
      $('#ttCookie').value = ''; $('#ttSign').value = ''; ttMsg('Disimpan. Bot memakainya dalam beberapa detik.'); ttPoll();
    } catch (e) { ttMsg('Gagal: ' + e.message, true); }
  };
  $('#ttDelAcc').onclick = async () => { if (!(await konfirm('Hapus cookie dan kunci dari database?'))) return; try { await rpc('tt_owner_hapus_akun', {}); ttMsg('Dihapus.'); ttPoll(); } catch (e) { ttMsg('Gagal: ' + e.message, true); } };
  $('#ttLogClr').onclick = async () => { try { await rpc('tt_owner_log_hapus', {}); ttPoll(); } catch (e) { ttMsg('Gagal: ' + e.message, true); } };
}

function ttPaint() {
  const i = TT.info; if (!i || !$('#ttSt')) return;
  const hidup = i.hb_umur != null && i.hb_umur < 30, st = hidup ? (ttSt[i.state] || i.state) : (i.token_set ? 'Offline (bot panel belum menyala)' : 'Token belum dibuat');
  $('#ttSt').innerHTML = `<h2>Status: ${esc(st)}</h2><p class="hint">${i.username ? 'Akun: @' + esc(i.username) + ' · ' : ''}Pesan masuk ${i.msg_in} · keluar ${i.msg_out}${i.versi ? ' · ' + esc(i.versi) : ''}</p>`;
  $('#ttCookieInfo').textContent = i.cfg.ada_cookie ? 'Cookie tersimpan (kosongkan kolom ini = pakai yang lama).' : 'Belum ada cookie.';
  $('#ttLive').textContent = 'Status Live: ' + (hidup ? i.live_state : 'mati');
  const sb = $('#ttSetup');
  if (sb && !sb.dataset.tok) sb.innerHTML = `<p class="hint">${i.token_set ? 'Token sudah dibuat.' : 'Belum ada token.'} Membuat token baru membuat token lama tidak berlaku.</p><button type="button" class="btn" id="ttTokBtn">Buat token bot</button><pre class="wa-log" id="ttEnv" hidden></pre>`;
  const tb = $('#ttTokBtn');
  if (tb && !tb.onclick) tb.onclick = async () => {
    try {
      const r = await rpc('tt_owner_token', {}); if (r.error) return ttMsg(ttErr(r.error), true);
      sb.dataset.tok = '1'; const u = (window.APP_CONFIG || {});
      const e = $('#ttEnv'); e.hidden = false; e.textContent = `SUPABASE_URL=${u.SUPABASE_URL}\nSUPABASE_KEY=${u.SUPABASE_ANON_KEY}\nTT_BOT_TOKEN=${r.token}\nCHROME_PATH=`;
      ttMsg('Token dibuat. Salin isi .env di bawah sekarang, hanya tampil sekali.');
    } catch (x) { ttMsg('Gagal: ' + x.message, true); }
  };
  const log = $('#ttLog'), near = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.textContent = i.log.map(x => `${ttJam(x.waktu)} [${x.l}] ${x.t}`).join('\n') || 'Belum ada log.';
  if (near) log.scrollTop = log.scrollHeight;
}
