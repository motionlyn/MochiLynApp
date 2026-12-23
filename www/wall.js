/* v124: (1) WALLPAPER khusus Owner, (2) kartu sambutan di Home dengan logo baru. Wallpaper butuh wallpaper-setup.sql.
   - Semua pengunjung melihat wallpaper (dibaca dari tabel site_wallpaper, disalin ke localStorage supaya tidak berkedip dan tidak diunduh ulang).
   - Owner mengatur lewat tombol ☰ > tab Tema > "Wallpaper (khusus Owner)": pilih gambar, lapisan penutup, blur, hapus.
   - Gambar dikompres di browser (maks 1600 px, JPEG) sebelum disimpan. Penulisan dibatasi RLS: hanya email Owner.
   Memakai (dipanggil saat dibutuhkan, bukan saat dimuat): api, isOwner dari app.js. */
(() => {
  'use strict';
  const cfg = window.APP_CONFIG || {};
  const root = document.documentElement;
  const OK = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, Math.round(Number(n)) || 0));
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* kuota penuh / diblokir: abaikan */ } return null; };
  const ownerOn = () => typeof isOwner === 'function' && isOwner();

  let el = null, curImg = null, busy = false, lastChk = 0, tmSave = 0;
  const st = { ver: 0, dim: 55, blur: 0 };

  /* ---------- lapisan wallpaper ---------- */
  function layer() {
    if (!el) { el = document.createElement('div'); el.id = 'wallpaper'; el.setAttribute('aria-hidden', 'true'); document.body.prepend(el); }
    return el;
  }
  function terapkan(img) {
    curImg = img && OK.test(img) ? img : null;
    if (curImg) {
      const e = layer();
      e.style.backgroundImage = 'url("' + curImg + '")';
      e.style.setProperty('--d', String(st.dim / 100));
      e.style.filter = st.blur ? 'blur(' + st.blur + 'px)' : '';
      e.style.transform = st.blur ? 'scale(1.08)' : '';
      root.dataset.wall = '1';
    } else {
      delete root.dataset.wall;
      if (el) el.style.backgroundImage = '';
    }
  }
  // dari cache dulu (instan)
  try {
    const m = JSON.parse(LS('wall:meta') || 'null');
    if (m) { st.dim = clamp(m.dim, 0, 95); st.blur = clamp(m.blur, 0, 20); }
    st.ver = Number(LS('wall:ver')) || 0;
    if (st.ver) terapkan(LS('wall:img'));
  } catch (e) { /* abaikan */ }

  /* ---------- ambil dari Supabase ---------- */
  async function cek(paksa) {
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || busy) return;
    const now = Date.now(); if (!paksa && now - lastChk < 60000) return; lastChk = now;
    const h = { apikey: cfg.SUPABASE_ANON_KEY };
    try {
      const r = await fetch(cfg.SUPABASE_URL + '/rest/v1/site_wallpaper?select=ver,dim,blur&id=eq.1', { headers: h });
      if (!r.ok) return;
      const a = await r.json(); if (!a.length || busy) return;
      const ver = Number(a[0].ver) || 0;
      st.dim = clamp(a[0].dim, 0, 95); st.blur = clamp(a[0].blur, 0, 20);
      let img = null;
      if (ver) {
        img = LS('wall:img');
        if (String(LS('wall:ver')) !== String(ver) || !img || !OK.test(img)) {
          const r2 = await fetch(cfg.SUPABASE_URL + '/rest/v1/site_wallpaper?select=data&id=eq.1', { headers: h });
          if (!r2.ok) return;
          const b = await r2.json(); img = b[0] && b[0].data;
          if (img && OK.test(img)) LS('wall:img', img); else img = null;
        }
      } else LS('wall:img', null);
      if (busy) return;
      st.ver = ver; LS('wall:ver', String(ver)); LS('wall:meta', JSON.stringify({ dim: st.dim, blur: st.blur }));
      terapkan(img); segarkanPanel();
    } catch (e) { /* offline: pakai cache */ }
  }
  cek(true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cek(false); });
  setInterval(() => { if (!document.hidden) cek(false); }, 180000);

  /* ---------- panel Owner (di ☰ > Tema) ---------- */
  const panelHtml = () => `<div id="wallOwn" class="wall-own">
    <p class="hmb-sec">Wallpaper (khusus Owner)</p>
    <div class="wall-prev" id="wallPrev" role="img" aria-label="Pratinjau wallpaper"><span>Belum ada wallpaper</span></div>
    <div class="wall-btns"><button type="button" class="mini" data-w="pick">🖼 Pilih gambar</button><button type="button" class="mini danger" data-w="del">Hapus</button></div>
    <input type="file" id="wallFile" accept="image/*" hidden>
    <label class="wall-rng">Lapisan penutup <b id="wallDimV">${st.dim}%</b><input type="range" id="wallDim" min="0" max="90" step="5" value="${Math.min(90, st.dim)}"></label>
    <label class="wall-rng">Blur <b id="wallBlurV">${st.blur}px</b><input type="range" id="wallBlur" min="0" max="12" step="1" value="${Math.min(12, st.blur)}"></label>
    <p class="hmb-hint">Hanya Owner yang bisa mengganti. Semua pengunjung melihatnya (maks 1 menit setelah disimpan). Naikkan "Lapisan penutup" kalau tulisan sulit terbaca.</p>
    <p class="err" id="wallMsg" role="status"></p>
  </div>`;
  const setMsg = (t, bad) => { const m = document.getElementById('wallMsg'); if (m) { m.textContent = t || ''; m.style.color = bad ? '' : 'var(--muted)'; } };
  function segarkanPanel() {
    const p = document.getElementById('wallPrev'); if (!p) return;
    p.style.backgroundImage = curImg ? 'url("' + curImg + '")' : '';
    p.classList.toggle('has', !!curImg);
    const d = document.getElementById('wallDim'), b = document.getElementById('wallBlur');
    if (d && document.activeElement !== d) { d.value = Math.min(90, st.dim); document.getElementById('wallDimV').textContent = st.dim + '%'; }
    if (b && document.activeElement !== b) { b.value = Math.min(12, st.blur); document.getElementById('wallBlurV').textContent = st.blur + 'px'; }
    const x = document.querySelector('[data-w="del"]'); if (x) x.disabled = !curImg;
  }
  function pasangPanel() {
    const body = document.getElementById('hmbBody'); if (!body || !ownerOn() || body.querySelector('#wallOwn')) return;
    const tb = document.querySelector('#menuDlg .hmb-tabs button[aria-selected="true"]');
    if (!tb || tb.dataset.t !== 'tema') return;
    body.insertAdjacentHTML('beforeend', panelHtml()); segarkanPanel();
  }
  const pesanGagal = e => {
    const t = String((e && e.message) || e);
    if (/site_wallpaper|PGRST2|relation|404/i.test(t) && !/row-level/i.test(t)) return 'Tabel belum ada. Jalankan wallpaper-setup.sql di Supabase > SQL Editor, lalu coba lagi.';
    if (/row-level|401|403|permission|JWT/i.test(t)) return 'Ditolak: hanya akun Owner yang bisa mengubah wallpaper. Coba login Owner ulang.';
    return 'Gagal menyimpan. Cek koneksi lalu coba lagi.';
  };

  function muat(file) {
    return new Promise((ok, no) => {
      const u = URL.createObjectURL(file), i = new Image();
      i.onload = () => { URL.revokeObjectURL(u); ok(i); };
      i.onerror = () => { URL.revokeObjectURL(u); no(new Error('Gambar tidak bisa dibaca.')); };
      i.src = u;
    });
  }
  async function kompres(file) {
    const im = await muat(file);
    let max = 1600, q = 0.8;
    for (let k = 0; k < 6; k++) {
      const sc = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * sc)); c.height = Math.max(1, Math.round(im.naturalHeight * sc));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/jpeg', q);
      if (out.length <= 1100000) return out;
      max = Math.round(max * 0.82); q = Math.max(0.55, q - 0.05);
    }
    throw new Error('Gambar terlalu besar, pilih gambar lain.');
  }
  async function simpanGambar(file) {
    busy = true; setMsg('Memproses gambar…');
    try {
      const img = await kompres(file);
      setMsg('Menyimpan…');
      const ver = Date.now();
      await api('/rest/v1/site_wallpaper?on_conflict=id', { method: 'POST', body: { id: 1, data: img, ver, dim: st.dim, blur: st.blur, updated_at: new Date().toISOString() }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      st.ver = ver; LS('wall:img', img); LS('wall:ver', String(ver)); LS('wall:meta', JSON.stringify({ dim: st.dim, blur: st.blur }));
      terapkan(img); segarkanPanel(); setMsg('Wallpaper tersimpan.');
    } catch (e) { setMsg(/terlalu besar|tidak bisa dibaca/.test(String(e.message)) ? e.message : pesanGagal(e), true); }
    finally { busy = false; }
  }
  async function hapus() {
    if (!(await konfirm('Hapus wallpaper untuk semua pengunjung?'))) return;
    busy = true; setMsg('Menghapus…');
    try {
      await api('/rest/v1/site_wallpaper?id=eq.1', { method: 'PATCH', body: { data: null, ver: 0, updated_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } });
      st.ver = 0; LS('wall:img', null); LS('wall:ver', '0'); terapkan(null); segarkanPanel(); setMsg('Wallpaper dihapus.');
    } catch (e) { setMsg(pesanGagal(e), true); }
    finally { busy = false; }
  }
  function jadwalSimpanAtur() {
    clearTimeout(tmSave);
    tmSave = setTimeout(async () => {
      try {
        await api('/rest/v1/site_wallpaper?id=eq.1', { method: 'PATCH', body: { dim: st.dim, blur: st.blur, updated_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } });
        LS('wall:meta', JSON.stringify({ dim: st.dim, blur: st.blur })); setMsg('Pengaturan tersimpan.');
      } catch (e) { setMsg(pesanGagal(e), true); }
    }, 600);
  }

  document.addEventListener('click', e => {
    if (e.target.closest('#menuBtn, #menuDlg .hmb-tabs button')) setTimeout(pasangPanel, 0);
    const b = e.target.closest('#wallOwn [data-w]'); if (!b || !ownerOn()) return;
    if (b.dataset.w === 'pick') document.getElementById('wallFile').click(); else if (b.dataset.w === 'del') hapus();
  });
  document.addEventListener('change', e => {
    if (e.target.id !== 'wallFile' || !ownerOn()) return;
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (f) { if (!/^image\//.test(f.type)) { setMsg('Pilih file gambar (JPG, PNG, atau WebP).', true); return; } simpanGambar(f); }
  });
  document.addEventListener('input', e => {
    const id = e.target.id; if ((id !== 'wallDim' && id !== 'wallBlur') || !ownerOn()) return;
    if (id === 'wallDim') { st.dim = clamp(e.target.value, 0, 90); document.getElementById('wallDimV').textContent = st.dim + '%'; }
    else { st.blur = clamp(e.target.value, 0, 12); document.getElementById('wallBlurV').textContent = st.blur + 'px'; }
    if (curImg) terapkan(curImg);           // terlihat langsung
    jadwalSimpanAtur();
  });

  /* ---------- kartu sambutan di Home ---------- */
  const app = document.getElementById('app');
  function hero() {
    if (!app || app.querySelector('.hero')) return;
    const h = app.querySelector(':scope > h1');
    if (!h || !/^\s*pilih menu\s*$/i.test(h.textContent)) return;
    const s = document.createElement('section'); s.className = 'hero';
    s.innerHTML = '<img src="img/logo.png?v=124" alt="" width="72" height="72" decoding="async"><div><b>MochiLyn</b><p>Harga, aplikasi premium, chat, dan games dalam satu tempat.</p></div>';
    h.before(s);
  }
  if (app) { new MutationObserver(hero).observe(app, { childList: true }); hero(); }
})();
