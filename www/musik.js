/* MUSIK WEBSITE (v151, v152: mp4 didukung + pesan error asli, v155: kontrol pindah ke menu ☰): suara/lagu latar di seluruh situs. Daftar lagu dikelola Owner (lagu-setup.sql), tombol on/off default ON untuk pengunjung.
   Widget mengambang di semua halaman (dipasang sekali lewat musikInit() dari init() di app.js), tidak hilang saat pindah menu.
   Memakai: rpc, esc, dlg, kabar, konfirm, isOwner (app.js, dialog.js). */
'use strict';
const MZ_KEY = 'musik_on';     // localStorage: '0' = dimatikan pengunjung ini. Tidak ada nilai = ON (default).
const MZ_VKEY = 'musik_vol';   // localStorage: volume 0..1. Tidak ada nilai = 35% (bawaan).
const MZ_VOL0 = 0.35;
function mzVolBaca() { let v = parseFloat(localStorage.getItem(MZ_VKEY)); return isFinite(v) ? Math.min(1, Math.max(0, v)) : MZ_VOL0; }
const MZ_MKEY = 'musik_mati';   // localStorage: salinan daftar menu tanpa musik (supaya tidak berkedip sebelum data server datang)
function mzMatiBaca() { try { const a = JSON.parse(localStorage.getItem(MZ_MKEY) || 'null'); if (Array.isArray(a)) return a.filter(x => typeof x === 'string'); } catch (e) { /* abaikan */ } return []; }
/* kunci menu dari alamat (#anime/xx -> anime, #k3 -> harga, #m/slug -> m_slug, kosong -> home); sama dengan kunci di Home (home.js) */
function mzKunci(h) { h = h == null ? location.hash : h; if (!h || h === '#') return 'home'; const x = h.slice(1); if (/^k\d+/.test(x)) return 'harga';
  if (/^m\//.test(x)) return 'm_' + (x.split('/')[1] || '').split(/[?#]/)[0].toLowerCase();   // v178: menu kustom Owner (#m/slug) -> m_slug
  return x.split(/[\/-]/)[0] || 'home'; }
const mzMenuMati = () => MZ.mati.has(mzKunci());
const mzOn = () => localStorage.getItem(MZ_KEY) !== '0';
const MZ = { list: [], i: 0, el: null, ready: false, started: false, bad: 0, want: mzOn(), vol: mzVolBaca(), mati: new Set(mzMatiBaca()) };   // mati = kunci menu yang TIDAK memutar lagu (diatur Owner)

/* ambil pesan asli dari server (JSON PostgREST) supaya penyebab gagal kelihatan */
function mzPesan(e) {
  let m = (e && e.message) || String(e || '');
  try { const j = JSON.parse(m); m = j.message || j.hint || j.details || m; } catch (x) { /* bukan JSON */ }
  return String(m).slice(0, 180);
}

function mzShuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; }

/* v155: tombol musik tidak lagi mengambang. Kontrol ada di menu ☰ (kiri atas) > tab Fitur > "Musik website". mzPaint() cuma memberi tahu menu supaya teksnya ikut berubah. */
function mzInfo() { const s = MZ.list[MZ.i]; return { ada: MZ.list.length > 0, want: !!MZ.want, on: !!(MZ.want && MZ.list.length), judul: s ? s.judul : '', vol: MZ.vol, mati: mzMenuMati() }; }
function mzPaint() { try { document.dispatchEvent(new CustomEvent('mz-update')); } catch (e) { /* abaikan */ } }

function mzPlayCur() {
  if (!MZ.el || !MZ.list.length || !mzBoleh()) return;
  const s = MZ.list[MZ.i];
  if (MZ.el.dataset.u !== s.url) { MZ.el.src = s.url; MZ.el.dataset.u = s.url; }
  MZ.el.play().then(() => { MZ.started = true; mzPaint(); }).catch(() => { /* perlu interaksi pengguna dulu, lihat mzArm() */ });
}
function mzNext() {
  if (!MZ.list.length) return;
  MZ.i++;
  if (MZ.i >= MZ.list.length) { MZ.list = mzShuffle(MZ.list); MZ.i = 0; }
  if (MZ.want) mzPlayCur();
}
function mzSet(on) {
  MZ.want = on;
  try { localStorage.setItem(MZ_KEY, on ? '1' : '0'); } catch (e) { /* abaikan */ }
  if (on) mzPlayCur(); else if (MZ.el) MZ.el.pause();
  mzPaint();
}

function mzSetVol(v) {
  v = Math.min(1, Math.max(0, Number(v) || 0)); MZ.vol = v;
  if (MZ.el) MZ.el.volume = v;
  try { localStorage.setItem(MZ_VKEY, String(v)); } catch (e) { /* abaikan */ }
}

/* banyak browser memblokir audio bersuara sebelum ada interaksi: coba putar sekali di sentuhan/klik pertama di situs mana pun */
function mzArm() {
  const go = () => { document.removeEventListener('pointerdown', go); document.removeEventListener('keydown', go); if (MZ.want && !MZ.started) mzPlayCur(); };
  document.addEventListener('pointerdown', go, { once: true }); document.addEventListener('keydown', go, { once: true });
}

async function mzMuat() {
  try {
    const [r] = await Promise.all([rpc('lagu_list', {}), mzMuatMenu()]);
    if (!Array.isArray(r)) throw new Error('format');
    MZ.list = mzShuffle(r); MZ.i = 0; MZ.ready = true;
    mzPaint();
    if (MZ.want && MZ.list.length) { mzPlayCur(); mzArm(); }
  } catch (e) { /* fitur belum aktif (lagu-setup.sql belum dijalankan) atau offline: widget tetap tampil, diam saja */ }
}

/* v176: lagu MATI saat keluar dari website (pindah aplikasi / tab lain / layar dikunci / tutup), lanjut lagi saat website dibuka kembali.
   v177: Owner mengatur lagu hanya diputar di menu tertentu (mis. AnimeLynn tanpa lagu). Daftar menu tanpa musik ada di tabel lagu_menu (lagu-menu-setup.sql).
   Aturan satu pintu: lagu hanya bunyi kalau Nyala + website terlihat + menu yang sedang dibuka tidak dimatikan Owner. */
const mzBoleh = () => !!(MZ.want && MZ.list.length && !document.hidden && !mzMenuMati());
function mzKeluar() { if (MZ.el && !MZ.el.paused) MZ.el.pause(); }
function mzSinkron() {
  if (MZ.el && MZ.list.length) {
    if (mzBoleh()) { if (MZ.el.paused && !MZ.el.ended) mzPlayCur(); }
    else if (!MZ.el.paused) MZ.el.pause();
  }
  mzPaint();
}
function mzSimpanMati(arr) {
  MZ.mati = new Set(arr);
  try { localStorage.setItem(MZ_MKEY, JSON.stringify(arr)); } catch (e) { /* abaikan */ }
  mzSinkron();
}
async function mzMuatMenu() {
  try { const r = await rpc('lagu_menu_list', {}); if (Array.isArray(r)) mzSimpanMati(r.filter(x => typeof x === 'string')); } catch (e) { /* lagu-menu-setup.sql belum dijalankan: semua menu tetap memutar lagu */ }
}

function musikInit() {
  if (document.getElementById('mzWrap')) return;
  const w = document.createElement('div'); w.id = 'mzWrap'; w.style.display = 'none';
  w.innerHTML = '<video id="mzAudio" preload="none" playsinline webkit-playsinline></video>';
  document.body.appendChild(w);
  MZ.el = document.getElementById('mzAudio');
  MZ.el.addEventListener('ended', () => { MZ.bad = 0; mzNext(); });
  /* lagu yang gagal dimuat (link mati / format tidak didukung): lompat ke berikutnya, berhenti kalau semua gagal */
  MZ.el.addEventListener('error', () => { if (!MZ.want || !MZ.list.length) return; if (++MZ.bad >= MZ.list.length) { MZ.bad = 0; return; } mzNext(); });
  MZ.el.volume = MZ.vol;
  /* v176: keluar website = lagu mati; v177: pindah ke menu yang dimatikan Owner = lagu mati */
  document.addEventListener('visibilitychange', mzSinkron);
  window.addEventListener('pagehide', mzKeluar);
  window.addEventListener('pageshow', mzSinkron);
  window.addEventListener('hashchange', mzSinkron);
  mzMuat();
}

/* ---------- upload file lagu langsung dari HP ke Supabase Storage (bucket publik "lagu", lihat lagu-setup.sql) ---------- */
const MZ_BUCKET = 'lagu', MZ_MAX = 50 * 1024 * 1024;
const MZ_PUB = () => cfg.SUPABASE_URL + '/storage/v1/object/public/' + MZ_BUCKET + '/';
const MZ_TIPE = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm' };

async function mzUnggah(file, onProg) {
  const ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!MZ_TIPE[ext]) throw new Error('Format .' + (ext || '?') + ' belum didukung. Pakai mp3, m4a, ogg, wav, atau mp4.');
  if (file.size > MZ_MAX) throw new Error('File terlalu besar, maksimal 50 MB.');
  const token = await getToken(); if (!token) throw new Error('Login Owner lagi.');
  const nama = Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.' + ext;
  return new Promise((ok, gagal) => {
    const x = new XMLHttpRequest();
    x.open('POST', cfg.SUPABASE_URL + '/storage/v1/object/' + MZ_BUCKET + '/' + nama);
    x.setRequestHeader('apikey', cfg.SUPABASE_ANON_KEY);
    x.setRequestHeader('Authorization', 'Bearer ' + token);
    x.setRequestHeader('Content-Type', MZ_TIPE[ext]);
    x.upload.onprogress = e => { if (e.lengthComputable && onProg) onProg(Math.round(e.loaded * 100 / e.total)); };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return ok(MZ_PUB() + nama);
      let m = x.responseText || ('HTTP ' + x.status); try { const j = JSON.parse(m); m = j.message || j.error || m; } catch (e) { /* bukan JSON */ }
      gagal(new Error(String(m).slice(0, 160)));
    };
    x.onerror = () => gagal(new Error('Koneksi terputus.'));
    x.send(file);
  });
}
/* lagu dihapus: file hasil upload ikut dihapus dari Storage (link luar tidak disentuh). Gagal = abaikan. */
async function mzHapusFile(url) {
  try {
    if (!url || !url.startsWith(MZ_PUB())) return;
    const token = await getToken(); if (!token) return;
    await fetch(cfg.SUPABASE_URL + '/storage/v1/object/' + MZ_BUCKET + '/' + url.slice(MZ_PUB().length), { method: 'DELETE', headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token } });
  } catch (e) { /* abaikan */ }
}

/* ---------- kelola lagu (Owner) ---------- */
async function mzKelola() {
  if (!isOwner()) return;
  const d = dlg('mzDlg', '<p class="hint" style="padding:18px">Memuat…</p>', 'pay');
  let list = [], edit = null;
  const err = t => { const e = d.querySelector('#mzErr'); if (e) e.textContent = t; };
  const draw = () => {
    d.innerHTML = `<h2>🎵 Musik website</h2><p class="hint">Daftar lagu untuk suara latar (acak, berulang). Isi URL dengan link langsung ke file (mp3/m4a/ogg/wav/mp4, atau link CDN yang kalau dibuka langsung memutar).</p>
      <ul class="bot-list">${list.length ? list.map(s => `<li><b>${esc(s.judul)}</b>${s.artis ? ' <small>— ' + esc(s.artis) + '</small>' : ''}<small>${!s.aktif ? ' · nonaktif' : ''}</small>
        <button type="button" class="mini" data-a="ubah" data-id="${s.id}">Ubah</button><button type="button" class="mini" data-a="${s.aktif ? 'off' : 'on'}" data-id="${s.id}">${s.aktif ? 'Matikan' : 'Aktifkan'}</button><button type="button" class="mini" data-a="hapus" data-id="${s.id}" data-j="${esc(s.judul)}">Hapus</button></li>`).join('') : '<li class="note">Belum ada lagu.</li>'}</ul>
      <form id="mzForm"><h3>${edit ? 'Ubah lagu' : 'Tambah lagu'}</h3>
        <label class="fld">Judul<input id="mzJ" maxlength="80" autocomplete="off" value="${esc(edit ? edit.judul : '')}" required></label>
        <label class="fld">Artis / penyanyi (opsional)<input id="mzA" maxlength="60" autocomplete="off" value="${esc(edit ? edit.artis : '')}"></label>
        <div class="fld"><span>Upload dari HP (mp3 / mp4, maks 50 MB)</span>
          <label class="btn ghost" for="mzFile" id="mzFileLbl" style="text-align:center">📁 Pilih file</label>
          <input type="file" id="mzFile" accept="audio/*,video/mp4,.mp3,.m4a,.ogg,.wav,.mp4" hidden>
          <small class="hint" id="mzProg" style="margin:0"></small></div>
        <label class="fld">Atau tempel URL file langsung (https://…mp3 / …mp4)<input id="mzU" maxlength="500" autocomplete="off" spellcheck="false" value="${esc(edit ? edit.url : '')}" required></label>
        <p class="err" id="mzErr" role="alert"></p>
        <div class="row">${edit ? '<button type="button" class="btn ghost" id="mzBatal">Batal ubah</button>' : ''}<button class="btn">${edit ? 'Simpan perubahan' : 'Tambah lagu'}</button></div></form>
      <div class="row"><button type="button" class="btn ghost" data-a="tutup">Tutup</button></div>`;
  };
  const muat = async () => { const r = await rpc('lagu_owner_list', {}); if (r.error) throw new Error(r.error); list = r; };
  const ulang = async () => { try { await muat(); draw(); } catch (e) { d.innerHTML = `<p class="err">Gagal memuat (pastikan lagu-setup.sql sudah dijalankan, atau login Owner lagi).</p><div class="row"><button type="button" class="btn ghost" data-a="tutup">Tutup</button></div>`; } };
  d.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, id = +b.dataset.id;
    if (a === 'tutup') { d.close(); return; }
    try {
      if (a === 'ubah') { edit = list.find(s => s.id === id) || null; draw(); return; }
      if (a === 'hapus') { if (!(await konfirm(`Hapus lagu "${b.dataset.j}"?`))) return; const s0 = list.find(z => z.id === id); const x = await rpc('lagu_owner_hapus', { p_id: id }); if (x.error) return err(x.error); if (s0) mzHapusFile(s0.url); }
      else if (a === 'on' || a === 'off') {
        const s = list.find(z => z.id === id); if (!s) return;
        const x = await rpc('lagu_owner_simpan', { p_id: id, p_judul: s.judul, p_artis: s.artis, p_url: s.url, p_urutan: s.urutan, p_aktif: a === 'on' });
        if (x.error) return err(x.error);
      }
      edit = null; await ulang(); mzMuat();
    } catch (e2) { err('Gagal: ' + mzPesan(e2)); }
  };
  d.onchange = async e => {
    if (e.target.id !== 'mzFile') return;
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const pr = d.querySelector('#mzProg'), lb = d.querySelector('#mzFileLbl');
    err(''); lb.style.pointerEvents = 'none'; lb.style.opacity = '.6'; pr.textContent = 'Mengunggah… 0%';
    try {
      const u = await mzUnggah(f, p => { pr.textContent = 'Mengunggah… ' + p + '%'; });
      d.querySelector('#mzU').value = u;
      const j = d.querySelector('#mzJ'); if (!j.value.trim()) j.value = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').slice(0, 80);
      pr.textContent = '✓ Terunggah: ' + f.name + '. Cek judulnya, lalu tekan tombol simpan di bawah.';
    } catch (e2) { pr.textContent = ''; err('Gagal unggah: ' + mzPesan(e2)); }
    lb.style.pointerEvents = ''; lb.style.opacity = ''; e.target.value = '';
  };
  d.onsubmit = async e => {
    if (e.target.id !== 'mzForm') return;
    e.preventDefault(); err('');
    const j = d.querySelector('#mzJ').value, a = d.querySelector('#mzA').value, u = d.querySelector('#mzU').value;
    try {
      const x = await rpc('lagu_owner_simpan', { p_id: edit ? edit.id : null, p_judul: j, p_artis: a, p_url: u, p_urutan: edit ? edit.urutan : null, p_aktif: edit ? edit.aktif : true });
      if (x.error) {
        err({ judul_tidak_valid: 'Judul 1-80 karakter.', artis_tidak_valid: 'Artis maksimal 60 karakter.', url_tidak_valid: 'URL harus diawali https:// dan valid.', terlalu_banyak: 'Maksimal 300 lagu.', bukan_owner: 'Login Owner lagi.' }[x.error] || 'Gagal menyimpan.');
        return;
      }
      edit = null; await ulang(); mzMuat(); kabar('Lagu tersimpan ✓');
    } catch (e2) { err('Gagal menyimpan: ' + mzPesan(e2) + ' (pastikan lagu-setup.sql v154 sudah dijalankan)'); }
  };
  await ulang();
}

/* ---------- atur lagu per menu (Owner, v177) ---------- */
async function mzMenuAtur() {
  if (!isOwner()) return;
  const d = dlg('mzMenuDlg', '<p class="hint" style="padding:18px">Memuat…</p>', 'pay');
  try { if (typeof kzMuat === 'function') await kzMuat(); } catch (e) { /* abaikan */ }
  const kz = (typeof kzDaftar === 'function' ? kzDaftar('menu') : []).filter(x => /^[a-z0-9][a-z0-9-]*$/.test(x.slug || '')).map(x => ['m_' + x.slug, (x.nama || x.slug) + ' (menu kustom)']);
  const daftar = [['home', 'Home (pilihan menu)']].concat(typeof HM_MENU !== 'undefined' ? HM_MENU : [], kz);   // v178: menu kustom Owner ikut
  let mati;
  try { const r = await rpc('lagu_menu_list', {}); if (!Array.isArray(r)) throw new Error('format'); mati = new Set(r); }
  catch (e) { d.innerHTML = '<p class="err">Gagal memuat. Pastikan lagu-menu-setup.sql sudah dijalankan di Supabase.</p><div class="row"><button type="button" class="btn ghost" data-a="tutup">Tutup</button></div>'; d.onclick = x => { if (x.target.closest('[data-a="tutup"]')) d.close(); }; return; }
  d.innerHTML = `<h2>🎵 Lagu per menu</h2><p class="hint">Centang menu yang boleh memutar lagu. Menu yang tidak dicentang akan sunyi (lagu berhenti saat pengunjung masuk ke menu itu, lanjut lagi di menu lain). Berlaku untuk semua pengunjung.</p>
    <div class="mz-rows">${daftar.map(([k, n]) => `<label class="mz-row"><input type="checkbox" data-k="${esc(k)}"${mati.has(k) ? '' : ' checked'}><span>${esc(n)}</span></label>`).join('')}</div>
    <p class="err" id="mzMenuErr"></p>
    <div class="row"><button type="button" class="btn ghost" data-a="semua">Centang semua</button><button type="button" class="btn ghost" data-a="kosong">Kosongkan</button></div>
    <div class="row"><button type="button" class="btn ghost" data-a="tutup">Batal</button><button type="button" class="btn" data-a="simpan">Simpan</button></div>`;
  d.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'tutup') { d.close(); return; }
    if (a === 'semua' || a === 'kosong') { d.querySelectorAll('.mz-row input').forEach(i => { i.checked = a === 'semua'; }); return; }
    if (a !== 'simpan') return;
    const er = d.querySelector('#mzMenuErr'); er.textContent = ''; b.disabled = true;
    const semua = [], off = [];
    d.querySelectorAll('.mz-row input').forEach(i => { semua.push(i.dataset.k); if (!i.checked) off.push(i.dataset.k); });
    try {
      const x = await rpc('lagu_menu_simpan', { p_mati: off, p_semua: semua });
      if (x.error) { er.textContent = x.error === 'bukan_owner' ? 'Login Owner lagi.' : 'Gagal menyimpan.'; b.disabled = false; return; }
      mzSimpanMati(off); d.close(); kabar('Pengaturan musik tersimpan ✓');
    } catch (e2) { er.textContent = 'Gagal menyimpan: ' + mzPesan(e2) + ' (pastikan lagu-menu-setup.sql sudah dijalankan)'; b.disabled = false; }
  };
}

/* v152: musik.js dimuat SETELAH app.js, jadi init() di app.js jalan sebelum musikInit() ada. Mulai sendiri di sini. */
musikInit();
