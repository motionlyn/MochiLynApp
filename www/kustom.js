/* MENU & TAB KUSTOM (v165). Owner menambah:
   - Menu Pilihan: kartu di Home dan/atau daftar "Menu website" di panel ☰ → halaman #m/<slug>
   - Pilihan Tab : tab baru di panel ☰ (di samping Fitur / Profil / Tema)
   Isi: 1 file HTML tunggal, atau HTML + CSS + JS terpisah. Isi tampil di iframe ber-sandbox (tanpa akses ke akun / data website ini).
   Halaman kelola Owner: #kustom. Data: tabel menu_kustom (kustom-setup.sql). */
(() => {
  'use strict';
  const EN = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COL = 'id,tipe,slug,nama,ikon,deskripsi,mode,tampil,akses,urutan,aktif';
  const SANDBOX = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads';
  let daftar = null, waktu = 0, memuat = null;
  const isi = new Map();   // slug -> {html,css,js,mode,t}

  const owner = () => { try { return isOwner(); } catch (e) { return false; } };
  const login = () => { try { return !!(isOwner() || chat); } catch (e) { return false; } };
  /* v180: akses = role minimal. semua < login (Member) < pro < editor < admin < subowner < owner. Urutan sama dengan ROLE_RANK di app.js. */
  const AKSES = [['semua', 'Semua orang (tanpa login)'], ['login', 'Member ke atas (harus login)'], ['pro', 'Pro ke atas'], ['editor', 'Editor ke atas'], ['admin', 'Admin ke atas'], ['subowner', 'SubOwner ke atas'], ['owner', 'Owner saja']];
  const AKSES_RANK = { login: 0, pro: 1, editor: 2, admin: 3, subowner: 4 };
  const AKSES_NAMA = { login: 'Member', pro: 'Pro', editor: 'Editor', admin: 'Admin', subowner: 'SubOwner', owner: 'Owner' };
  const rank = () => { try { return typeof myRank === 'function' ? myRank() : 0; } catch (e) { return 0; } };
  const bolehAkses = a => a === 'semua' || (a === 'owner' ? owner() : (a in AKSES_RANK) && login() && rank() >= AKSES_RANK[a]);
  const boleh = it => bolehAkses(it.akses);
  /* v181: menu / tab yang rolenya kurang TETAP tampil (bertanda 🔒), hanya tidak bisa dibuka. */
  const LABEL = a => a === 'owner' ? 'Khusus Owner' : a === 'login' ? 'Harus masuk' : (AKSES_NAMA[a] || a) + ' ke atas';
  const tandai = x => boleh(x) ? x : Object.assign({}, x, { kunci: LABEL(x.akses), nama0: x.nama, nama: x.nama + ' 🔒' });
  function pesanHtml(v) {
    const n = EN(v.nama0 || v.nama), min = AKSES_NAMA[v.akses] || '';
    let isi, tbl = '';
    if (v.akses === 'owner') isi = 'Menu ini khusus Owner.';
    else if (!login()) { isi = 'Menu ini hanya untuk akun yang sudah masuk' + (v.akses === 'login' ? '.' : ' (minimal role ' + min + ').'); tbl = '<button type="button" class="btn" data-kzgo="' + n + '">Masuk / Daftar</button>'; }
    else isi = 'Menu ini untuk role ' + min + ' ke atas. Role kamu belum cukup untuk membukanya.';
    return '<section class="notice kz-blok"><h2>🔒 ' + n + '</h2><p>' + isi + '</p>' + tbl + '</section>';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-kzgo]'); if (!b) return;
    if (typeof loginGo === 'function') loginGo('Masuk dulu untuk membuka ' + b.dataset.kzgo + '.'); else location.hash = '#login';
  });

  async function muat(paksa) {
    if (!paksa && daftar && Date.now() - waktu < 60000) return daftar;
    if (memuat) return memuat;
    memuat = (async () => {
      try {
        const r = await api('/rest/v1/menu_kustom?select=' + COL + '&order=urutan.asc,nama.asc&limit=200');
        daftar = Array.isArray(r) ? r : []; waktu = Date.now();
      } catch (e) { if (!daftar) daftar = []; waktu = Date.now() - 50000; }   // tabel belum ada / offline: coba lagi 10 dtk lagi
      memuat = null;
      document.dispatchEvent(new CustomEvent('kz-update'));
      return daftar;
    })();
    return memuat;
  }
  async function ambil(slug) {
    const c = isi.get(slug); if (c && Date.now() - c.t < 120000) return c;
    const r = await api('/rest/v1/menu_kustom?slug=eq.' + encodeURIComponent(slug) + '&select=*&limit=1');
    if (!r || !r[0]) throw new Error('tidak_ada');
    const v = Object.assign({ t: Date.now() }, r[0]); isi.set(slug, v); return v;
  }
  /* daftar untuk menu.js / Home: tipe 'menu' atau 'tab', yang aktif dan boleh dilihat */
  window.kzDaftar = (tipe, di) => (daftar || []).filter(x => x.aktif && x.tipe === tipe && (!di || x.tampil === 'keduanya' || x.tampil === di)).map(tandai);
  window.kzMuat = muat;
  /* Pilihan Menu Tab (v168): tab tambahan di dalam menu induk (AnimeLynn / MangaLynn / Nimegami) */
  const INDUK = { anime: 'AnimeLynn', manga: 'MangaLynn', nimegami: 'Nimegami' };
  window.kzSub = induk => (daftar || []).filter(x => x.aktif && x.tipe === 'subtab' && x.induk === induk).map(tandai);
  window.kzSubBody = async slug => '<div class="kz-subwrap">' + await window.kzFrame(slug, 'kz-subframe') + '</div>';
  document.addEventListener('kz-update', () => {
    try {
      if (document.getElementById('anTabs') && typeof anTabsPaint === 'function') anTabsPaint();
      if (document.getElementById('mnTabs') && typeof mnTabsPaint === 'function') mnTabsPaint();
    } catch (e) { /* abaikan */ }
  });
  /* ---------- daftar Kelola dengan tombol ▲ ▼ (v181): urutan menu / tab kustom, per jenis ---------- */
  const GRUP = [['menu', 'Menu Pilihan (Home + ☰)'], ['tab', 'Pilihan Tab (☰)']].concat(Object.keys(INDUK).map(k => ['subtab:' + k, 'Tab di ' + INDUK[k]]));
  const grupDari = (l, g) => { const p = g.split(':'); return l.filter(x => x.tipe === p[0] && (p[0] !== 'subtab' || x.induk === p[1])); };
  const aksesTxt = a => a === 'semua' ? 'semua orang' : a === 'login' ? 'Member ke atas' : a === 'owner' ? 'Owner saja' : (AKSES_NAMA[a] || a) + ' ke atas';
  function barisKz(x, i, n, mode) {
    const sl = EN(x.slug), info = aksesTxt(x.akses) + (x.aktif ? '' : ' · nonaktif');
    const mv = '<span class="kz-mv"><button type="button" class="mini" data-kzmv="up" data-s="' + sl + '" aria-label="Naik"' + (i === 0 ? ' disabled' : '') + '>▲</button><button type="button" class="mini" data-kzmv="dn" data-s="' + sl + '" aria-label="Turun"' + (i === n - 1 ? ' disabled' : '') + '>▼</button></span>';
    if (mode === 'panel') return '<div class="kz-r"><a class="hmb-it" href="#kustom/' + sl + '"><span class="hmb-ic">' + EN(x.ikon) + '</span><span class="kz-tx">' + EN(x.nama) + '<small>' + info + ' · ubah</small></span></a>' + mv + '</div>';
    return '<div class="kz-row' + (x.aktif ? '' : ' off') + '"><span class="kz-ic">' + EN(x.ikon) + '</span><div class="kz-nm"><b>' + EN(x.nama) + '</b><small>' + info + '</small></div>' + mv
      + '<a class="mini" href="#kustom/' + sl + '">Ubah</a>' + (x.tipe === 'menu' ? '<a class="mini" href="#m/' + sl + '">Buka</a>' : '') + '</div>';
  }
  function daftarKz(mode) {
    const l = daftar || [];
    if (!l.length) return '<div class="kz-kel" data-m="' + mode + '"><p class="' + (mode === 'panel' ? 'hmb-hint' : 'note') + '">Belum ada menu / tab kustom. Jalankan kustom-setup.sql kalau tabel belum dibuat.</p></div>';
    return '<div class="kz-kel" data-m="' + mode + '"><p class="' + (mode === 'panel' ? 'hmb-hint' : 'hint') + '">Atur urutan dengan ▲ ▼ (tersimpan untuk semua pengunjung). Urutan menu di Home diatur di panel “Tata letak menu Home”.</p>'
      + GRUP.map(g => { const a = grupDari(l, g[0]); if (!a.length) return ''; return (mode === 'panel' ? '<p class="hmb-sec">' : '<p class="kz-gh"><b>') + EN(g[1]) + ' (' + a.length + ')' + (mode === 'panel' ? '</p><div class="hmb-list">' : '</b></p><div class="kz-list">') + a.map((x, i) => barisKz(x, i, a.length, mode)).join('') + '</div>'; }).join('') + '</div>';
  }
  /* geser satu menu / tab ke atas (-1) atau bawah (+1) dalam kelompoknya; urutan ditulis ulang 10, 20, 30… */
  async function geser(slug, arah) {
    const l = daftar || [], it = l.find(x => x.slug === slug); if (!it) return;
    const a = l.filter(x => x.tipe === it.tipe && (it.tipe !== 'subtab' || x.induk === it.induk));
    const i = a.indexOf(it), j = i + arah; if (j < 0 || j >= a.length) return;
    a.splice(i, 1); a.splice(j, 0, it);
    const t = new Date().toISOString();
    try {
      await Promise.all(a.map((x, n) => [x, (n + 1) * 10]).filter(o => o[0].urutan !== o[1]).map(o => api('/rest/v1/menu_kustom?id=eq.' + o[0].id, { method: 'PATCH', body: { urutan: o[1], diubah: t }, headers: { Prefer: 'return=minimal' } })));
    } finally { isi.clear(); await muat(true); }
  }
  let geserJalan = false;
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-kzmv]'); if (!b || b.disabled || geserJalan) return;
    e.preventDefault(); const w = b.closest('.kz-kel'); if (!w) return;
    geserJalan = true; w.querySelectorAll('[data-kzmv]').forEach(x => { x.disabled = true; });
    let gagal = false;
    try { await geser(b.dataset.s, b.dataset.kzmv === 'up' ? -1 : 1); } catch (x) { gagal = true; }
    geserJalan = false;
    if (!w.isConnected) return;
    const m = w.dataset.m; w.outerHTML = daftarKz(m);
    if (gagal) { const n = document.querySelector('.kz-kel[data-m="' + m + '"]'); if (n) n.insertAdjacentHTML('afterbegin', '<p class="err" role="alert">Gagal menyimpan urutan. Pastikan login Owner.</p>'); }
  });
  /* Tab "Kelola" di panel ☰ (khusus Owner): daftar menu / tab kustom + tombol tambah. Penyuntingan penuh di halaman #kustom/... */
  window.kzKelolaHtml = () => '<p class="hmb-hint" style="margin-top:0">Menu Pilihan = kartu di Home / daftar Menu website. Pilihan Tab = tab baru di panel ini. Isi: HTML tunggal, atau HTML + CSS + JS terpisah.</p>'
    + '<div class="hmb-list"><a class="hmb-it" href="#kustom/baru"><span class="hmb-ic">＋</span>Tambah menu / tab baru</a></div>'
    + daftarKz('panel');

  /* ---------- dokumen iframe ---------- */
  const amanJs = s => String(s || '').replace(/<\/(script)/gi, '<\\/$1');
  const amanCss = s => String(s || '').replace(/<\/(style)/gi, '<\\/$1');
  function dokumen(v) {
    const dasar = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
    if (v.mode === 'html') {
      const h = String(v.html || '');
      if (/<html[\s>]/i.test(h) || /<!doctype/i.test(h)) {
        return /<meta[^>]+viewport/i.test(h) ? h : h.replace(/<head[^>]*>/i, m => m + '<meta name="viewport" content="width=device-width,initial-scale=1">');
      }
      return '<!doctype html><html><head>' + dasar + '</head><body>' + h + '</body></html>';
    }
    return '<!doctype html><html><head>' + dasar + '<style>' + amanCss(v.css) + '</style></head><body>' + String(v.html || '') + (v.js ? '<script>' + amanJs(v.js) + '<\/script>' : '') + '</body></html>';
  }
  function frameHtml(v, cls) {
    return '<iframe class="kz-frame ' + (cls || '') + '" sandbox="' + SANDBOX + '" allow="clipboard-write; fullscreen; autoplay" referrerpolicy="no-referrer" title="' + EN(v.nama) + '" srcdoc="' + EN(dokumen(v)) + '"></iframe>';
  }
  window.kzFrame = async (slug, cls) => {
    await muat();
    const it = (daftar || []).find(x => x.slug === slug);
    if (it && !bolehAkses(it.akses)) return pesanHtml(it);   // v181: tab tetap tampil, isinya diganti pesan role
    const v = await ambil(slug);
    return bolehAkses(v.akses) ? frameHtml(v, cls) : pesanHtml(v);
  };

  /* ---------- Home: kartu tambahan ---------- */
  function kzHome() {
    const rest = document.querySelector('#app #tRest .tiles-in'), nav = document.querySelector('#app .tiles');
    if (!nav) return;
    const taruh = () => {
      document.querySelectorAll('#app .tile.kz-tile, #app .kz-kelola').forEach(n => n.remove());
      const host = rest || nav;
      const its = window.kzDaftar('menu', 'home');
      host.insertAdjacentHTML('beforeend', its.map(x => `<a class="tile kz-tile${x.kunci ? ' kz-kunci' : ''}" href="#m/${EN(x.slug)}"><span class="tile-key">${EN(x.ikon || '✦')}</span><span class="tile-name">${EN(x.nama)}</span><span class="tile-sub">${x.kunci ? '🔒 ' + EN(x.kunci) + ' · ' : ''}${EN(x.deskripsi || 'Menu tambahan')}</span></a>`).join(''));
      if (typeof tataSetelahKustom === 'function') tataSetelahKustom();   // v179: menu kustom ikut tata letak Home (urutan / Menu Lainnya)
    };
    if (daftar) taruh();
    muat().then(() => { if (document.querySelector('#app .tiles')) taruh(); });
  }
  window.kzHome = kzHome;

  /* ---------- halaman menu #m/<slug> ---------- */
  async function viewKz(h) {
    const slug = decodeURIComponent((h.split('/')[1] || '').split('?')[0]);
    document.title = 'Menu';
    app.innerHTML = '<a class="back" href="#">Menu utama</a><p class="note">Memuat…</p>';
    let v;
    try { v = await ambil(slug); } catch (e) {
      if (location.hash !== h) return;
      app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Menu tidak ditemukan</h2><p>Menu <b>' + EN(slug) + '</b> tidak ada atau belum dibuat.</p></section>'; return;
    }
    if (location.hash !== h) return;
    document.title = v.nama;
    if (!v.aktif && !owner()) { app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>' + EN(v.nama) + '</h2><p>Menu ini sedang dinonaktifkan.</p></section>'; return; }
    if (!bolehAkses(v.akses)) { app.innerHTML = '<a class="back" href="#">Menu utama</a>' + pesanHtml(v); return; }
    app.innerHTML = '';
    penuh(v);
  }

  /* Layar penuh (v166): isi menu memenuhi seluruh layar, tanpa header / bingkai website. Tombol kecil ‹ di pojok untuk kembali. */
  function tutupPenuh() {
    const e = document.getElementById('kzFull'); if (e) e.remove();
    document.documentElement.classList.remove('kz-lock');
    window.removeEventListener('hashchange', tutupPenuh);
  }
  function penuh(v) {
    tutupPenuh();
    const w = document.createElement('div'); w.id = 'kzFull'; w.className = 'kz-full';
    w.innerHTML = frameHtml(v, 'kz-fs') + '<div class="kz-fab" id="kzFab"><button type="button" class="kz-fb" id="kzFb" aria-label="Opsi" aria-expanded="false">‹</button><div class="kz-fm"><a href="#">⌂ Menu utama</a>' + (owner() ? '<a href="#kustom/' + EN(v.slug) + '">✏ Ubah</a>' : '') + '</div></div>';
    document.body.appendChild(w); document.documentElement.classList.add('kz-lock');
    const fab = w.querySelector('#kzFab'), fb = w.querySelector('#kzFb');
    fb.onclick = () => { const o = !fab.classList.contains('on'); fab.classList.toggle('on', o); fb.setAttribute('aria-expanded', o); fb.textContent = o ? '›' : '‹'; };
    window.addEventListener('hashchange', tutupPenuh);
  }

  /* ---------- kelola (Owner) #kustom, #kustom/<slug>, #kustom/baru ---------- */
  const SLUG = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const KOSONG = { id: '', tipe: 'menu', slug: '', nama: '', ikon: '✦', deskripsi: '', mode: 'html', html: '', css: '', js: '', tampil: 'keduanya', akses: 'semua', urutan: 100, aktif: true, induk: '' };

  async function viewKelola(h) {
    document.title = 'Kelola Menu & Tab';
    if (!owner()) { app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Kelola Menu &amp; Tab</h2><p>Khusus Owner. Masuk sebagai Owner dulu.</p></section>'; return; }
    const sub = decodeURIComponent((h.split('/')[1] || '').split('?')[0]);
    if (sub) return formKz(sub);
    app.innerHTML = '<a class="back" href="#">Menu utama</a><h1>Kelola Menu &amp; Tab</h1><p class="note">Memuat…</p>';
    const l = await muat(true);
    if (!/^#kustom\/?$/.test(location.hash)) return;
    app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Kelola Menu &amp; Tab</h1>
      <section class="notice"><p><b>Menu Pilihan</b> = kartu di Home dan/atau daftar di panel ☰. <b>Pilihan Tab</b> = tab baru di panel ☰. Isinya HTML tunggal, atau HTML + CSS + JS terpisah.</p>
      <a class="btn" href="#kustom/baru" style="display:inline-block;text-decoration:none">+ Tambah baru</a></section>
      ${daftarKz('page')}`;
  }

  async function formKz(sub) {
    let d = Object.assign({}, KOSONG);
    if (sub !== 'baru') {
      app.innerHTML = '<a class="back" href="#kustom">Kelola</a><p class="note">Memuat…</p>';
      try { isi.delete(sub); d = Object.assign(d, await ambil(sub)); } catch (e) { app.innerHTML = '<a class="back" href="#kustom">Kelola</a><section class="notice"><p>Menu tidak ditemukan.</p></section>'; return; }
      if (location.hash !== '#kustom/' + sub) return;
    }
    const baru = !d.id;
    const opt = (v, t, cur) => `<option value="${v}"${cur === v ? ' selected' : ''}>${t}</option>`;
    app.innerHTML = `<a class="back" href="#kustom">Kelola</a><h1>${baru ? 'Tambah' : 'Ubah'} menu / tab</h1>
    <form class="kz-form" id="kzF" autocomplete="off">
      <label class="fld">Jenis<select id="kzTipe">${opt('menu', '1. Menu Pilihan (kartu di Home + daftar ☰)', d.tipe)}${opt('tab', '2. Pilihan Tab (tab baru di panel ☰)', d.tipe)}${opt('subtab', '3. Pilihan Menu Tab (tab baru di dalam menu, seperti AnimeLynn)', d.tipe)}</select></label>
      <div class="kz-2"><label class="fld">Nama<input id="kzNama" maxlength="40" required value="${EN(d.nama)}" placeholder="Kalkulator"></label>
      <label class="fld">Ikon<input id="kzIkon" maxlength="8" value="${EN(d.ikon)}" placeholder="🧮"></label></div>
      <label class="fld">Alamat (slug)<input id="kzSlug" maxlength="40" required pattern="[a-z0-9][a-z0-9\\-]*" value="${EN(d.slug)}" placeholder="kalkulator"><small>Huruf kecil, angka, tanda minus. Menu dibuka lewat #m/alamat.</small></label>
      <label class="fld" id="kzDescW">Deskripsi singkat (di kartu Home)<input id="kzDesc" maxlength="160" value="${EN(d.deskripsi)}"></label>
      <label class="fld" id="kzIndW">Menu induk (tab ditambahkan ke menu ini)<select id="kzInd">${Object.keys(INDUK).map(i => opt(i, INDUK[i], d.induk || 'anime')).join('')}</select></label>
      <label class="fld">Role minimal untuk membuka<select id="kzAkses">${AKSES.map(a => opt(a[0], a[1], d.akses)).join('')}</select><small>Pengunjung dengan role di bawah ini tetap melihat menunya di Home / ☰ (bertanda 🔒), tetapi tidak bisa membukanya. Urutan role: Member &lt; Pro &lt; Editor &lt; Admin &lt; SubOwner &lt; Owner.</small></label>
      <div class="kz-2"><label class="fld">Urutan (kecil = di atas)<input id="kzUrut" type="number" inputmode="numeric" value="${+d.urutan || 100}"></label>
      <label class="fld">Status<select id="kzAktif">${opt('1', 'Aktif', d.aktif ? '1' : '0')}${opt('0', 'Nonaktif', d.aktif ? '1' : '0')}</select></label></div>
      <fieldset class="kz-mode"><legend>Cara mengisi</legend>
        <label><input type="radio" name="kzMode" value="html"${d.mode === 'html' ? ' checked' : ''}> HTML tunggal (1 file, boleh sudah berisi &lt;style&gt; dan &lt;script&gt;)</label>
        <label><input type="radio" name="kzMode" value="terpisah"${d.mode === 'terpisah' ? ' checked' : ''}> JS + CSS + HTML terpisah</label></fieldset>
      <div class="kz-ed"><div class="kz-edh"><b id="kzHL">HTML</b><label class="mini kz-up">📂 Pilih file<input type="file" accept=".html,.htm,text/html,text/plain" data-to="kzHtml" hidden></label></div><textarea id="kzHtml" rows="10" spellcheck="false" placeholder="&lt;h1&gt;Halo&lt;/h1&gt;">${EN(d.html)}</textarea></div>
      <div class="kz-ed kz-sep"><div class="kz-edh"><b>CSS</b><label class="mini kz-up">📂 Pilih file<input type="file" accept=".css,text/css,text/plain" data-to="kzCss" hidden></label></div><textarea id="kzCss" rows="7" spellcheck="false" placeholder="body{font-family:sans-serif}">${EN(d.css)}</textarea></div>
      <div class="kz-ed kz-sep"><div class="kz-edh"><b>JS</b><label class="mini kz-up">📂 Pilih file<input type="file" accept=".js,text/javascript,application/javascript,text/plain" data-to="kzJs" hidden></label></div><textarea id="kzJs" rows="7" spellcheck="false" placeholder="document.body.append('Halo')">${EN(d.js)}</textarea></div>
      <p class="hint">Isi berjalan di iframe terisolasi (tidak bisa membaca akun / data website ini, tapi boleh memuat gambar / API dari internet). Simpan dulu lalu cek lewat tombol Pratinjau.</p>
      <p class="err" id="kzErr" role="alert"></p>
      <div class="row kz-act"><button type="submit" class="btn" id="kzSave">Simpan</button><button type="button" class="btn ghost" id="kzPrev">Pratinjau</button>${baru ? '' : '<button type="button" class="btn ghost danger" id="kzDel">Hapus</button>'}</div>
      <div id="kzPv"></div>
    </form>`;
    const $$ = id => document.getElementById(id);
    const sync = () => {
      const t = $$('kzTipe').value, m = document.querySelector('input[name=kzMode]:checked').value;
      $$('kzDescW').style.display = t === 'menu' ? '' : 'none'; $$('kzIndW').style.display = t === 'subtab' ? '' : 'none';
      document.querySelectorAll('.kz-sep').forEach(e => { e.style.display = m === 'terpisah' ? '' : 'none'; });
      $$('kzHL').textContent = m === 'terpisah' ? 'HTML (isi <body>)' : 'HTML tunggal';
    };
    $$('kzF').addEventListener('change', e => {
      if (e.target.type === 'file') {
        const f = e.target.files && e.target.files[0]; if (!f) return;
        if (f.size > 600000) { $$('kzErr').textContent = 'File terlalu besar (maks 600 KB).'; e.target.value = ''; return; }
        const rd = new FileReader(); rd.onload = () => { $$(e.target.dataset.to).value = String(rd.result || ''); $$('kzErr').textContent = ''; if (!$$('kzNama').value) $$('kzNama').value = f.name.replace(/\.[^.]+$/, '').slice(0, 40); }; rd.readAsText(f); e.target.value = '';
      }
      sync();
    });
    $$('kzNama').addEventListener('input', () => { if (baru && !$$('kzSlug').dataset.sentuh) $$('kzSlug').value = SLUG($$('kzNama').value); });
    $$('kzSlug').addEventListener('input', () => { $$('kzSlug').dataset.sentuh = '1'; });
    sync();
    const ambilForm = () => ({
      tipe: $$('kzTipe').value, slug: SLUG($$('kzSlug').value), nama: $$('kzNama').value.trim(), ikon: $$('kzIkon').value.trim() || '✦',
      deskripsi: $$('kzDesc').value.trim(), mode: document.querySelector('input[name=kzMode]:checked').value,
      html: $$('kzHtml').value, css: $$('kzCss').value, js: $$('kzJs').value,
      tampil: $$('kzTipe').value === 'menu' ? 'keduanya' : 'menu', induk: $$('kzTipe').value === 'subtab' ? $$('kzInd').value : '', akses: $$('kzAkses').value, urutan: parseInt($$('kzUrut').value, 10) || 100, aktif: $$('kzAktif').value === '1'
    });
    $$('kzPrev').onclick = () => { const v = ambilForm(); $$('kzPv').innerHTML = '<p class="hmb-sec">Pratinjau</p>' + frameHtml(Object.assign({ nama: v.nama || 'Pratinjau' }, v), 'kz-prev'); $$('kzPv').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $$('kzF').onsubmit = async e => {
      e.preventDefault(); const v = ambilForm(), err = $$('kzErr'), b = $$('kzSave'); err.textContent = '';
      if (!v.nama) { err.textContent = 'Nama wajib diisi.'; return; }
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(v.slug)) { err.textContent = 'Alamat hanya huruf kecil, angka, dan tanda minus.'; return; }
      if (v.mode === 'html' && !v.html.trim()) { err.textContent = 'Isi HTML masih kosong.'; return; }
      if (v.mode === 'terpisah') { v.html = v.html; }
      b.disabled = true; b.textContent = 'Menyimpan…';
      try {
        v.diubah = new Date().toISOString();
        if (baru) await api('/rest/v1/menu_kustom', { method: 'POST', body: v, headers: { Prefer: 'return=minimal' } });
        else await api('/rest/v1/menu_kustom?id=eq.' + d.id, { method: 'PATCH', body: v, headers: { Prefer: 'return=minimal' } });
        isi.clear(); await muat(true); location.hash = '#kustom';
      } catch (x) {
        const m = String(x.message || x);
        err.textContent = /duplicate|23505/.test(m) ? 'Alamat itu sudah dipakai menu lain. Ganti alamatnya.' : /menu_kustom/.test(m) && /does not exist|schema cache|404/.test(m) ? 'Tabel belum ada. Jalankan kustom-setup.sql di Supabase > SQL Editor dulu.' : 'Gagal menyimpan: ' + m.slice(0, 160);
        b.disabled = false; b.textContent = 'Simpan';
      }
    };
    const del = $$('kzDel');
    if (del) del.onclick = async () => {
      if (!confirm('Hapus “' + d.nama + '”? Tidak bisa dibatalkan.')) return;
      try { await api('/rest/v1/menu_kustom?id=eq.' + d.id, { method: 'DELETE', headers: { Prefer: 'return=minimal' } }); isi.clear(); await muat(true); location.hash = '#kustom'; }
      catch (x) { $$('kzErr').textContent = 'Gagal menghapus: ' + String(x.message || x).slice(0, 160); }
    };
  }

  window.viewKustom = h => { tutupPenuh(); return /^#kustom/.test(h) ? viewKelola(h) : viewKz(h); };
  muat();
  if (/^#(m\/|kustom)/.test(location.hash) && typeof route === 'function') route();
  else if ((location.hash === '' || location.hash === '#') && typeof kzHome === 'function') kzHome();
})();
