/* SERVER MINECRAFT BEDROCK (v50): halaman #servermc, menu K, KHUSUS OWNER.
   Mengontrol server Bedrock yang jalan di panel Pterodactyl (folder mc-bot/) lewat Supabase (servermc-setup.sql): status, nyalakan / matikan / restart, konsol,
   pemain, pengaturan server.properties, backup, log. Semua RPC dicek chat_is_owner() di server; halaman ini hanya tampilan. Terpisah dari Bot WA (wabot.js) dan Bot Tele (tele.js).
   Memakai: app, esc, $, cfg, rpc, isOwner (app.js). */
'use strict';

const MC = { tok: 0, info: null, built: false, newTok: '', msgT: 0 };
const MC_STATE = {
  online: ['Online', 'ok'], memulai: ['Memulai server…', 'wait'], berhenti: ['Mematikan server…', 'wait'], memasang: ['Memasang server…', 'wait'], backup: ['Online (membuat backup…)', 'ok'],
  mati: ['Mati', 'off'], belum_terpasang: ['Server belum dipasang', 'off'], crash: ['Berhenti sendiri (crash)', 'off'], offline: ['Offline', 'off']
};
const MC_ERR = {
  bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', token_belum_dibuat: 'Buat token sinkron dulu (bagian "Sambungkan panel").', antrean_penuh: 'Antrean perintah penuh, tunggu bot memprosesnya.',
  url_tidak_valid: 'Link harus dari minecraft.net, berbentuk https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.x.x.x.zip', perintah_tidak_valid: 'Perintah kosong atau lebih dari 250 karakter.',
  nama_backup_tidak_valid: 'Nama backup tidak valid.', kunci_tidak_dikenal: 'Ada pengaturan yang tidak dikenal.', nilai_tidak_valid: 'Nilai tidak valid', nilai_di_luar_batas: 'Nilai di luar batas',
  jam_tidak_valid: 'Jam harus 0 - 168.', alamat_tidak_valid: 'Alamat hanya boleh huruf, angka, titik, minus, titik dua (tanpa http:// dan tanpa spasi).', keep_tidak_valid: 'Jumlah backup disimpan harus 1 - 20.', data_tidak_valid: 'Data tidak valid.'
};
const mcErr = r => (MC_ERR[r.error] || ('Gagal: ' + r.error)) + (r.kunci ? ' (' + r.kunci + ')' : '');
const mcFmtUp = s => { s = +s || 0; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + ' hr ' : '') + (h ? h + ' jam ' : '') + m + ' mnt'; };
const mcJam = t => { try { return new Date(t).toLocaleTimeString('id-ID', { hour12: false }); } catch (e) { return ''; } };
const mcTgl = t => { try { return new Date(t).toLocaleString('id-ID', { hour12: false, dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return ''; } };

/* Skema server.properties (harus sama dengan mc_prop_aturan di servermc-setup.sql). t: teks / nama / pilih / int / desimal / bool */
const MC_SCH = [
  ['Umum', [
    ['server-name', 'teks', 'Nama server (tampil di daftar server)', { max: 60 }],
    ['gamemode', 'pilih', 'Mode permainan', { o: ['survival', 'creative', 'adventure'] }],
    ['force-gamemode', 'bool', 'Paksa mode permainan untuk semua pemain (abaikan mode tersimpan pemain)'],
    ['difficulty', 'pilih', 'Tingkat kesulitan', { o: ['peaceful', 'easy', 'normal', 'hard'] }],
    ['allow-cheats', 'bool', 'Izinkan cheat / perintah (/gamemode, /give, dll)'],
    ['max-players', 'int', 'Maksimal pemain', { min: 1, max: 500 }],
    ['default-player-permission-level', 'pilih', 'Izin pemain baru', { o: ['visitor', 'member', 'operator'] }],
    ['allow-list', 'bool', 'Allowlist: hanya pemain di daftar yang boleh masuk']
  ]],
  ['Dunia', [
    ['level-name', 'nama', 'Nama dunia (nama folder; huruf, angka, spasi, _ . -)', { max: 60 }],
    ['level-seed', 'teks', 'Seed dunia (kosong = acak). Berlaku untuk dunia BARU', { max: 40 }],
    ['level-type', 'pilih', 'Tipe dunia (untuk dunia baru)', { o: ['DEFAULT', 'FLAT', 'LEGACY'] }]
  ]],
  ['Jaringan', [
    ['server-port', 'int', 'Port IPv4 (UDP). Harus sama dengan port yang diberikan panel', { min: 1024, max: 65535 }],
    ['server-portv6', 'int', 'Port IPv6 (UDP)', { min: 1024, max: 65535 }],
    ['online-mode', 'bool', 'Wajib login Xbox Live (matikan hanya kalau paham risikonya)'],
    ['enable-lan-visibility', 'bool', 'Tampil di tab LAN / Teman'],
    ['compression-algorithm', 'pilih', 'Algoritma kompresi', { o: ['zlib', 'snappy'] }],
    ['compression-threshold', 'int', 'Ambang kompresi paket (byte)', { min: 0, max: 65535 }]
  ]],
  ['Performa', [
    ['view-distance', 'int', 'Jarak pandang maksimal (chunk). Kecil = lebih ringan', { min: 5, max: 96 }],
    ['tick-distance', 'int', 'Jarak simulasi (chunk, 4 - 12). Kecil = lebih ringan', { min: 4, max: 12 }],
    ['max-threads', 'int', 'Maksimal thread (0 = otomatis)', { min: 0, max: 64 }],
    ['player-idle-timeout', 'int', 'Tendang pemain diam setelah N menit (0 = tidak)', { min: 0, max: 100000 }]
  ]],
  ['Anti-curang & pemain', [
    ['server-authoritative-movement', 'pilih', 'Gerakan diatur server', { o: ['client-auth', 'server-auth', 'server-auth-with-rewind'] }],
    ['server-authoritative-block-breaking', 'bool', 'Penghancuran blok divalidasi server'],
    ['player-position-acceptance-threshold', 'desimal', 'Toleransi selisih posisi pemain', { min: 0, max: 100 }],
    ['player-movement-action-direction-threshold', 'desimal', 'Ambang arah aksi gerakan (0 - 1)', { min: 0, max: 1 }],
    ['chat-restriction', 'pilih', 'Pembatasan chat', { o: ['None', 'Dropped', 'Disabled'] }],
    ['disable-player-interaction', 'bool', 'Matikan interaksi antar pemain'],
    ['disable-persona', 'bool', 'Matikan skin Persona'],
    ['disable-custom-skins', 'bool', 'Matikan skin kustom'],
    ['texturepack-required', 'bool', 'Wajib pakai texture pack server']
  ]],
  ['Lanjutan', [
    ['content-log-file-enabled', 'bool', 'Simpan log konten ke file'],
    ['emit-server-telemetry', 'bool', 'Kirim telemetri server'],
    ['client-side-chunk-generation-enabled', 'bool', 'Chunk boleh dibuat di sisi klien'],
    ['block-network-ids-are-hashes', 'bool', 'ID blok jaringan berupa hash']
  ]]
];

function mcMsg(t, bad) {
  const el = $('#mcMsg'); if (!el) return;
  el.textContent = t; el.className = bad ? 'err' : 'hint';
  clearTimeout(MC.msgT); if (t) MC.msgT = setTimeout(() => { const e = $('#mcMsg'); if (e) e.textContent = ''; }, 8000);
}

function viewServerMC() {
  document.title = 'ServerMC – MochiLyn';
  MC.tok++; MC.built = false; MC.info = null;
  if (!isOwner()) {
    app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>ServerMC</h2><p>Menu ini khusus Owner. Login lewat tombol <b>Owner</b> di kanan atas, halaman ini terbuka otomatis setelah masuk.</p></section>';
    return;
  }
  app.innerHTML = '<a class="back" href="#">Menu utama</a><h1>Server Minecraft Bedrock</h1><p class="note" id="mcLoad">Memuat…</p><div id="mcBox"></div>';
  mcLoop(MC.tok);
}

async function mcLoop(my) {
  if (my !== MC.tok || location.hash !== '#servermc' || !isOwner()) return;
  await mcPoll();
  setTimeout(() => mcLoop(my), document.hidden ? 10000 : 3000);
}

async function mcPoll() {
  const my = MC.tok;
  try {
    const r = await rpc('mc_owner_info', {});
    if (my !== MC.tok) return;
    if (r && r.error) { const l = $('#mcLoad'); if (l) { l.hidden = false; l.textContent = r.error === 'bukan_owner' ? 'Sesi Owner habis. Login ulang.' : r.error; } return; }
    if (!r || typeof r !== 'object') throw new Error('balasan kosong');
    MC.info = r;
    if (!MC.built) mcBuild();
    mcPaint();
  } catch (e) {
    const l = $('#mcLoad');
    const miss = /mc_owner_info|PGRST202|404/.test(String(e.message));
    if (l && !MC.built) { l.hidden = false; l.textContent = miss ? 'Fungsi database belum ada. Jalankan servermc-setup.sql di Supabase > SQL Editor.' : 'Gagal memuat: ' + e.message; }
    else if (MC.built) mcMsg('Koneksi ke server terputus, mencoba lagi…', true);
  }
}

function mcFieldHtml(f, val) {
  const [k, t, label, o] = f, id = 'mcp_' + k;
  if (t === 'bool') return `<label class="wa-chk"><input type="checkbox" id="${id}" ${val === 'true' ? 'checked' : ''}> ${esc(label)}</label>`;
  if (t === 'pilih') return `<label class="fld">${esc(label)}<select id="${id}">${o.o.map(x => `<option value="${esc(x)}" ${x === val ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
  if (t === 'int' || t === 'desimal') return `<label class="fld">${esc(label)}<input id="${id}" inputmode="${t === 'int' ? 'numeric' : 'decimal'}" value="${esc(val)}" autocomplete="off"></label>`;
  return `<label class="fld">${esc(label)}<input id="${id}" maxlength="${o.max}" value="${esc(val)}" autocomplete="off" ${t === 'nama' ? 'autocapitalize="none"' : ''}></label>`;
}

/* ---------- kerangka (dibuat sekali supaya kolom isian tidak hilang saat data diperbarui) ---------- */
function mcBuild() {
  MC.built = true;
  const l = $('#mcLoad'); if (l) l.hidden = true;
  const P = MC.info.pengaturan || {}, O = MC.info.opsi || {};
  $('#mcBox').innerHTML = `
  <section class="notice wa-card"><div id="mcSt"></div><p id="mcMsg" class="hint" aria-live="polite"></p><div id="mcLast"></div></section>

  <section class="notice wa-card" id="mcSetup"><h2>Sambungkan panel</h2><div id="mcSetupBody"></div></section>

  <div id="mcMain">
  <section class="notice wa-card"><h2>Alamat server (untuk pemain)</h2>
    <div class="wa-grid"><span>IP / domain</span><b id="mcIp">-</b><span>Port</span><b id="mcPort">-</b></div>
    <p class="hint" id="mcIpNote"></p>
    <div class="row wa-row"><button type="button" class="mini" id="mcAddrCopy">Salin IP:port</button></div>
    <label class="fld">IP / domain server (isi sesuai panel; kosong = pakai IP yang dideteksi bot)<input id="mcAddr" maxlength="100" autocomplete="off" autocapitalize="none" placeholder="mis. 123.45.67.89 atau mc.domainmu.com" value="${esc(String(O.alamat || ''))}"></label>
    <button type="button" class="btn" id="mcAddrSave">Simpan alamat</button>
    <p class="hint">Di Minecraft Bedrock: Play &gt; Servers &gt; Add Server, isi Server Address = IP / domain, Port = angka di atas. Port diubah di Pengaturan server (Jaringan) dan harus sama dengan port UDP dari panel.</p>
  </section>

  <section class="notice wa-card"><h2>Kontrol server</h2>
    <div class="row wa-row"><button type="button" class="mini" id="mcStart">Nyalakan</button><button type="button" class="mini" id="mcRestart">Restart</button><button type="button" class="mini" id="mcStop">Matikan</button><button type="button" class="mini danger" id="mcKill">Paksa matikan</button></div>
    <p class="hint">Matikan = server menyimpan dunia lalu berhenti, dan tetap mati walau panel di-restart sampai kamu menyalakannya lagi. "Paksa matikan" hanya kalau server macet (dunia bisa kehilangan progres terakhir). Bot WA dan Bot Tele tidak ikut berhenti.</p>
  </section>

  <section class="notice wa-card"><h2>Pasang / update server</h2>
    <p class="hint">Ambil link <b>Ubuntu (Linux)</b> terbaru dari minecraft.net/en-us/download/server/bedrock (klik kanan tombol Download &gt; salin alamat tautan), tempel di bawah. Dunia, server.properties, allowlist, dan permissions yang sudah ada TIDAK ditimpa. Server harus mati saat memasang.</p>
    <label class="fld">Link unduhan (.zip)<input id="mcUrl" inputmode="url" autocomplete="off" autocapitalize="none" placeholder="https://www.minecraft.net/bedrockdedicatedserver/bin-linux/bedrock-server-1.21.x.x.zip"></label>
    <button type="button" class="btn" id="mcPasang">Pasang / update</button>
  </section>

  <section class="notice wa-card"><h2>Konsol</h2>
    <pre class="wa-log" id="mcLog" tabindex="0"></pre>
    <div class="row wa-row"><input id="mcCmd" maxlength="250" placeholder="say halo   |   list   |   gamerule keepinventory true" autocomplete="off" autocapitalize="none" style="flex:1;min-width:0"><button type="button" class="mini" id="mcCmdSend">Kirim</button></div>
    <div class="row wa-row"><button type="button" class="mini" data-c="list">list</button><button type="button" class="mini" data-c="save query">save query</button><button type="button" class="mini" data-c="time set day">siang</button><button type="button" class="mini" data-c="weather clear">cerah</button></div>
    <button type="button" class="mini" id="mcLogClr">Bersihkan log</button>
  </section>

  <section class="notice wa-card"><h2>Pemain</h2>
    <div id="mcPl"></div>
    <label class="fld">Nama pemain (Xbox gamertag)<input id="mcNm" maxlength="40" autocomplete="off" autocapitalize="none"></label>
    <div class="row wa-row"><button type="button" class="mini" data-p="allowlist add">Tambah allowlist</button><button type="button" class="mini" data-p="allowlist remove">Hapus allowlist</button><button type="button" class="mini" data-p="op">Jadikan operator</button><button type="button" class="mini" data-p="deop">Cabut operator</button><button type="button" class="mini danger" data-p="kick">Kick</button></div>
    <p class="hint">Allowlist hanya berlaku kalau opsi "Allowlist" di Pengaturan server menyala (perlu restart). Operator = admin dalam game.</p>
  </section>

  <section class="notice wa-card"><h2>Pengaturan server (server.properties)</h2>
    <p class="hint">Disimpan ke database, lalu ditulis ke server.properties tiap server dinyalakan. <b>Berlaku setelah server di-restart.</b> Mengganti nama dunia / seed membuat dunia BARU (dunia lama tetap ada di folder).</p>
    ${MC_SCH.map(([g, fs]) => `<details class="mc-grp" ${g === 'Umum' ? 'open' : ''}><summary><b>${esc(g)}</b></summary>${fs.map(f => mcFieldHtml(f, P[f[0]] === undefined ? '' : String(P[f[0]]))).join('')}</details>`).join('')}
    <button type="button" class="btn" id="mcCfgSave">Simpan pengaturan</button>
  </section>

  <section class="notice wa-card"><h2>Otomatis</h2>
    <label class="wa-chk"><input type="checkbox" id="mcOAs" ${O.auto_start !== false ? 'checked' : ''}> Nyalakan server otomatis saat panel start</label>
    <label class="wa-chk"><input type="checkbox" id="mcOAr" ${O.auto_restart !== false ? 'checked' : ''}> Nyalakan ulang otomatis kalau crash (maks 3x per 10 menit)</label>
    <label class="fld">Restart terjadwal tiap N jam (0 = mati)<input id="mcORj" inputmode="numeric" value="${esc(String(O.restart_jam || 0))}" autocomplete="off"></label>
    <label class="fld">Backup otomatis tiap N jam (0 = mati)<input id="mcOBj" inputmode="numeric" value="${esc(String(O.backup_jam || 0))}" autocomplete="off"></label>
    <label class="fld">Jumlah backup yang disimpan (1 - 20; yang lebih lama dihapus)<input id="mcOBk" inputmode="numeric" value="${esc(String(O.backup_keep || 3))}" autocomplete="off"></label>
    <button type="button" class="btn" id="mcOptSave">Simpan opsi</button>
  </section>

  <section class="notice wa-card"><h2>Backup dunia</h2>
    <div id="mcBk"></div>
    <button type="button" class="btn" id="mcBackup">Buat backup sekarang</button>
    <p class="hint">Backup dibuat aman walau server sedang menyala. Memulihkan backup hanya bisa saat server mati; dunia lama disimpan di folder <code>worlds.sebelum-pulihkan</code>. Backup tersimpan di panel (mc-bot/backups), unduh lewat File Manager panel kalau mau disimpan di luar.</p>
  </section>
  </div>

  <details class="notice wa-card"><summary><b>Panduan pasang di Pterodactyl (bersama bot WA &amp; bot Tele)</b></summary>
    <ol class="wa-steps">
      <li>Jalankan <code>servermc-setup.sql</code> di Supabase (sekali). Tidak menyentuh tabel bot WA / Tele.</li>
      <li>Di bagian "Sambungkan panel" di atas, tekan <b>Buat token sinkron</b> lalu salin isi <code>.env</code>-nya.</li>
      <li>Panel: buat folder <code>mc-bot</code>, upload <code>mc-bot/index.js</code> dan <code>package.json</code> ke dalamnya, buat <code>mc-bot/.env</code> dari isi tadi. Tanpa library, tidak perlu npm install.</li>
      <li>Tiga program di satu server: upload <code>start-semua.js</code> (versi baru) ke folder utama panel, Startup &gt; file utama <code>start-semua.js</code>, restart server. Bot WA dan Bot Tele tidak diubah.</li>
      <li>Di panel, buka port server Minecraft (UDP). Isi <b>Port IPv4</b> di Pengaturan server sama dengan port yang diberikan panel. Pemain masuk lewat IP panel + port itu.</li>
      <li>Status di atas jadi "Server belum dipasang": tempel link unduhan di "Pasang / update server", lalu Nyalakan.</li>
      <li>RAM: server Bedrock butuh sekitar 1 GB atau lebih; bot WA + Tele + server MC berbagi batas RAM panel yang sama. Kecilkan jarak pandang / jarak simulasi kalau panel sempit.</li>
    </ol>
  </details>`;

  const fire = (aksi, data, ok, tanyaDulu) => async () => {
    if (tanyaDulu && !(await konfirm(tanyaDulu))) return;
    mcMsg('Mengirim perintah…');
    try {
      const r = await rpc('mc_owner_aksi', { p_aksi: aksi, p_data: data ? data() : {} });
      if (r && r.error) return mcMsg(mcErr(r), true);
      mcMsg(ok || 'Perintah dikirim. Bot mengambilnya dalam beberapa detik.'); mcPoll();
    } catch (e) { mcMsg('Gagal: ' + e.message, true); }
  };
  $('#mcStart').onclick = fire('start');
  $('#mcRestart').onclick = fire('restart', null, null, 'Restart server? Pemain yang sedang main akan terputus sebentar.');
  $('#mcStop').onclick = fire('stop', null, null, 'Matikan server? Pemain yang sedang main akan terputus.');
  $('#mcKill').onclick = fire('kill', null, null, 'Paksa matikan server? Progres dunia terakhir bisa hilang. Pakai hanya kalau server macet.');
  $('#mcPasang').onclick = fire('pasang', () => ({ url: $('#mcUrl').value.trim() }), 'Pemasangan dimulai. Pantau status dan log di atas.');
  $('#mcCmdSend').onclick = async () => { const c = $('#mcCmd').value; await fire('perintah', () => ({ cmd: c }), 'Perintah dikirim. Hasilnya muncul di konsol.')(); $('#mcCmd').value = ''; };
  $('#mcCmd').onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('#mcCmdSend').click(); } };
  document.querySelectorAll('#mcBox [data-c]').forEach(b => { b.onclick = fire('perintah', () => ({ cmd: b.dataset.c }), 'Perintah dikirim.'); });
  document.querySelectorAll('#mcBox [data-p]').forEach(b => {
    b.onclick = () => {
      const n = $('#mcNm').value.trim();
      if (!n || /["\\]/.test(n)) return mcMsg('Isi nama pemain dulu (tanpa tanda kutip).', true);
      const c = b.dataset.p + ' "' + n + '"';
      fire('perintah', () => ({ cmd: c }), 'Perintah dikirim: ' + c)();
    };
  });
  $('#mcPl').onclick = ev => { const b = ev.target.closest('[data-pick]'); if (b) $('#mcNm').value = b.dataset.pick; };
  $('#mcBackup').onclick = fire('backup', null, 'Backup dimulai. Hasilnya di "Perintah terakhir".');
  $('#mcBk').onclick = async ev => {
    const h = ev.target.closest('[data-del]'), r = ev.target.closest('[data-res]');
    if (h && (await konfirm('Hapus backup ' + h.dataset.del + '?'))) fire('backup_hapus', () => ({ nama: h.dataset.del }), 'Backup dihapus.')();
    if (r && (await konfirm('Pulihkan dunia dari ' + r.dataset.res + '? Dunia sekarang dipindah ke worlds.sebelum-pulihkan. Server harus mati.'))) fire('backup_pulihkan', () => ({ nama: r.dataset.res }), 'Pemulihan dimulai.')();
  };
  $('#mcAddrSave').onclick = async () => {
    try {
      const r = await rpc('mc_owner_alamat', { p_alamat: $('#mcAddr').value });
      mcMsg(r && r.error ? mcErr(r) : 'Alamat disimpan.', !!(r && r.error)); if (!(r && r.error)) mcPoll();
    } catch (e) { mcMsg('Gagal: ' + e.message, true); }
  };
  $('#mcAddrCopy').onclick = async () => {
    const t = mcAlamat(MC.info); if (!t.ip) return mcMsg('IP belum diketahui. Isi kolom IP / domain lalu Simpan.', true);
    const teks = t.ip + ':' + t.port;
    try { await navigator.clipboard.writeText(teks); mcMsg('Disalin: ' + teks); } catch (e) { mcMsg('Salin manual: ' + teks); }
  };
  $('#mcLogClr').onclick = async () => { try { await rpc('mc_owner_log_hapus', {}); mcPoll(); } catch (e) { mcMsg('Gagal: ' + e.message, true); } };

  $('#mcCfgSave').onclick = async () => {
    const d = {};
    for (const [, fs] of MC_SCH) for (const f of fs) {
      const el = $('#mcp_' + f[0]); if (!el) continue;
      d[f[0]] = f[1] === 'bool' ? (el.checked ? 'true' : 'false') : el.value.trim();
    }
    try {
      const r = await rpc('mc_owner_pengaturan', { p_data: d });
      mcMsg(r && r.error ? mcErr(r) : 'Pengaturan disimpan. Berlaku setelah server di-restart.', !!(r && r.error));
    } catch (e) { mcMsg('Gagal: ' + e.message, true); }
  };
  $('#mcOptSave').onclick = async () => {
    try {
      const r = await rpc('mc_owner_opsi', { p_auto_start: $('#mcOAs').checked, p_auto_restart: $('#mcOAr').checked, p_restart_jam: parseInt($('#mcORj').value, 10), p_backup_jam: parseInt($('#mcOBj').value, 10), p_backup_keep: parseInt($('#mcOBk').value, 10) });
      mcMsg(r && r.error ? mcErr(r) : 'Opsi disimpan. Bot memakainya dalam beberapa detik.', !!(r && r.error));
    } catch (e) { mcMsg('Gagal: ' + e.message, true); }
  };
}

/* ---------- isi dinamis ---------- */
function mcAlamat(i) {
  const o = i.opsi || {}, port = String((i.pengaturan || {})['server-port'] || '19132');
  const manual = String(o.alamat || '').trim();
  return { ip: manual || i.ip_terdeteksi || '', port, otomatis: !manual && !!i.ip_terdeteksi };
}
function mcPaint() {
  const i = MC.info; if (!i) return;
  const age = i.hb_umur;
  const alive = age !== null && age !== undefined && age <= 45;
  let st = MC_STATE[i.state] || [i.state, 'off'];
  if (!i.token_set) st = ['Panel belum disambungkan', 'off'];
  else if (!alive) st = ['mc-bot tidak aktif (server panel belum jalan?)', 'off'];
  const jumlah = (i.pemain || []).length, maxp = (i.pengaturan || {})['max-players'] || '?';
  const online = alive && (i.state === 'online' || i.state === 'backup');
  $('#mcSt').innerHTML = `<div class="wa-badge wa-${st[1]}"><i></i><b>${esc(st[0])}</b></div>
    <div class="wa-grid">
      <span>Versi server</span><b>${esc((alive && i.versi) || '-')}</b>
      <span>Pemain</span><b>${online ? jumlah + ' / ' + esc(String(maxp)) : '-'}</b>
      <span>Alamat</span><b>${esc(mcAlamat(i).ip ? mcAlamat(i).ip + ':' + mcAlamat(i).port : 'port ' + mcAlamat(i).port + ' (IP belum diisi)')}</b>
      <span>Aktif</span><b>${online && i.uptime_s !== null ? esc(mcFmtUp(i.uptime_s)) : '-'}</b>
      <span>RAM server</span><b>${alive && i.mem_mb ? i.mem_mb + ' MB' : '-'}</b>
      <span>Ukuran dunia</span><b>${alive && i.disk_mb !== null && i.disk_mb !== undefined ? i.disk_mb + ' MB' : '-'}</b>
      <span>Terakhir lapor</span><b>${age === null || age === undefined ? 'belum pernah' : age + ' detik lalu'}</b>
    </div>${i.info && alive ? `<p class="hint"><b>${esc(i.info)}</b></p>` : ''}${i.bot_versi && alive ? `<p class="hint">${esc(i.bot_versi)}</p>` : ''}`;

  const ad = mcAlamat(i);
  $('#mcIp').textContent = ad.ip || 'belum diketahui'; $('#mcPort').textContent = ad.port + ' (UDP)';
  $('#mcIpNote').textContent = ad.otomatis ? 'IP ini terdeteksi otomatis oleh bot dan bisa berbeda dari IP di panel. Cocokkan dengan panel, kalau beda isi manual di bawah.' : (ad.ip ? '' : 'IP belum bisa dideteksi. Lihat IP / domain di panel Pterodactyl (halaman Console) lalu isi di bawah.');

  const needSetup = !i.token_set || !alive;
  $('#mcSetup').hidden = !needSetup && !MC.newTok;
  mcSetupPaint(i);
  $('#mcMain').hidden = !i.token_set || !alive;

  const sibuk = ['memasang', 'berhenti'].includes(i.state);
  const jalan = i.state === 'online' || i.state === 'memulai' || i.state === 'backup';
  $('#mcStart').hidden = jalan || sibuk || i.state === 'belum_terpasang';
  $('#mcStop').hidden = !jalan;
  $('#mcRestart').hidden = !jalan;
  $('#mcKill').hidden = !(jalan || i.state === 'berhenti');
  $('#mcCmdSend').disabled = i.state !== 'online';

  const L = $('#mcLast');
  L.innerHTML = (i.antri && i.antri.length) ? '<p class="hint"><b>Perintah terakhir</b></p><ul class="wa-q">' + i.antri.map(a =>
    `<li class="wa-q-${esc(a.status)}"><span>${esc(a.aksi)}</span><em>${esc(a.status)}</em>${a.hasil ? `<small>${esc(a.hasil)}</small>` : ''}</li>`).join('') + '</ul>' : '';

  const pl = i.pemain || [];
  $('#mcPl').innerHTML = online ? (pl.length ? '<div class="row wa-row">' + pl.map(n => `<button type="button" class="mini" data-pick="${esc(n)}">${esc(n)}</button>`).join('') + '</div><p class="hint">Ketuk nama untuk mengisi kolom di bawah.</p>' : '<p class="note">Tidak ada pemain online.</p>') : '<p class="note">Server tidak online.</p>';

  const bk = i.backups || [];
  $('#mcBk').innerHTML = bk.length ? bk.map(b =>
    `<div class="wa-cmd"><div><b>${esc(b.n)}</b> <small>${esc(String(b.mb))} MB · ${esc(mcTgl(b.t))}</small></div><div class="row wa-row"><button type="button" class="mini" data-res="${esc(b.n)}">Pulihkan</button><button type="button" class="mini danger" data-del="${esc(b.n)}">Hapus</button></div></div>`).join('')
    : '<p class="note">Belum ada backup.</p>';

  const lg = $('#mcLog'), stick = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30;
  lg.textContent = (i.log && i.log.length) ? i.log.map(x => `${mcJam(x.waktu)} ${x.l === 'mc' ? '' : '[' + x.l + '] '}${x.t}`).join('\n') : 'Belum ada log.';
  if (stick) lg.scrollTop = lg.scrollHeight;
}

function mcEnv(tok) { return `SUPABASE_URL=${cfg.SUPABASE_URL}\nSUPABASE_KEY=${cfg.SUPABASE_ANON_KEY}\nMC_SYNC_TOKEN=${tok}`; }
function mcSetupPaint(i) {
  const b = $('#mcSetupBody'); if (!b) return;
  const key = (i.token_set ? 1 : 0) + '|' + MC.newTok;
  if (b.dataset.k === key && b.dataset.k !== undefined) return;
  b.dataset.k = key;
  const tokHtml = MC.newTok ? `<p class="hint"><b>Token sinkron baru dibuat.</b> Tempel isi ini ke file <code>mc-bot/.env</code> di panel. Token hanya tampil sekali di sini (hilang kalau halaman ditutup).</p>
      <pre class="wa-log" id="mcEnv" tabindex="0">${esc(mcEnv(MC.newTok))}</pre><button type="button" class="mini" id="mcCopy">Salin isi .env</button>` : '';
  b.innerHTML = `<p class="hint">${i.token_set ? 'Token sinkron sudah dibuat. Kalau mc-bot di panel tidak melapor, cek file <code>mc-bot/.env</code> dan pastikan server panel menyala (start-semua.js).' : 'Belum ada token sinkron. mc-bot di panel memakainya untuk bicara dengan database (terpisah dari token bot WA / Tele).'}</p>
    ${tokHtml}<button type="button" class="btn${i.token_set ? ' ghost' : ''}" id="mcTokBtn">${i.token_set ? 'Buat token sinkron baru (token lama mati)' : 'Buat token sinkron'}</button>`;
  $('#mcTokBtn').onclick = async () => {
    if (i.token_set && !(await konfirm('Token lama langsung tidak berlaku. mc-bot di panel harus diberi token baru. Lanjut?'))) return;
    try {
      const r = await rpc('mc_owner_token', {});
      if (r && r.error) return mcMsg(mcErr(r), true);
      MC.newTok = r.token; mcMsg('Token dibuat.'); mcPoll();
    } catch (e) { mcMsg('Gagal: ' + e.message, true); }
  };
  const cp = $('#mcCopy');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(mcEnv(MC.newTok)); mcMsg('Isi .env disalin.'); } catch (e) { const t = $('#mcEnv'); if (t) { const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } mcMsg('Salin manual: isi sudah dipilih.'); } };
}

if (location.hash === '#servermc' && typeof route === 'function') route();
