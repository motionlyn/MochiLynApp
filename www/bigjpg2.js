/* UPSCALING BIGJPG v2 (v67): menu Home "N", halaman #bigjpg2.
   - Menggunakan skrip `bigjpgv2.js` yang disimpan aman di tabel SQL Supabase (`bigjpg2_script` lewat bigjpg2-setup.sql).
   - Owner mengupload file `bigjpgv2.js` lewat bagian "Panel Owner" di halaman ini; browser pengunjung tidak pernah menerima isi kode JS tersebut.
   - Edge Function `bigjpg2` membaca skrip dari SQL via service role lalu menjalankan alur upscale gratis Bigjpg di server.
   Memakai: app, esc, $, cfg, isOwner, tokenNow, chat, needLogin, getToken, rpc (app.js), upCdn (upscale.js), rwSimpan / rwTawar / rwRender / rwKode (riwayat.js). */
'use strict';

const BJ2_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/bigjpg2';
const BJ2_MAX_BYTES = 5 * 1024 * 1024;
const BJ2_MAX_DIM = 3000;

const BJ2_STYLE = [['art', 'Ilustrasi / Anime'], ['photo', 'Foto']];
const BJ2_SC = [['1', '2×'], ['2', '4×']];
const BJ2_NZ = [['-1', 'Tanpa'], ['0', 'Rendah'], ['1', 'Sedang'], ['2', 'Tinggi'], ['3', 'Tertinggi']];
const BJ2_FMT = [['default', 'Default'], ['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']];

const BJ2T = {
  file: null,
  url: '',
  resUrl: '',
  dim: null,
  busy: false,
  cancel: false,
  fid: '',
  opt: { style: 'art', x2: '1', noise: '-1', format: 'default' }
};

const bj2Get = k => { try { return localStorage.getItem('mbj2:' + k); } catch (e) { return null; } };
const bj2Set = (k, v) => { try { localStorage.setItem('mbj2:' + k, v); } catch (e) { /* abaikan */ } };
const bj2Err = m => { const e = new Error(m); e.userMsg = m; return e; };
const bj2Wait = ms => new Promise(r => setTimeout(r, ms));
const bj2MB = n => n >= 1048576 ? (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const bj2Ext = t => ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[t] || '');
const bj2St = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; };

const BJ2_PESAN = {
  sesi_habis: 'Sesi habis. Masuk lagi ke akun Chat dulu.',
  skrip_belum_diupload: 'Skrip bigjpgv2.js belum diupload oleh Owner di Panel Owner.',
  skrip_tidak_valid: 'Isi skrip di SQL tidak valid. Silakan upload ulang file bigjpgv2.js.',
  service_key_kosong: 'Fungsi bigjpg2 belum benar: SUPABASE_SERVICE_ROLE_KEY tidak terbaca di Edge Function.',
  database_gagal: 'Database bermasalah. Pastikan bigjpg2-setup.sql dan bigjpg-setup.sql sudah dijalankan.',
  url_salah: 'Alamat gambar dari DropToCDN tidak dikenali.',
  fid_salah: 'FID task tidak valid.',
  dimensi_salah: 'Dimensi gambar melebihi batas gratis Bigjpg (maks 3000×3000px).',
  ukuran_salah: 'Ukuran gambar melebihi batas gratis Bigjpg (maks 5 MB).'
};

async function bj2Call(aksi, extra) {
  const h = { apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
  if (isOwner()) {
    try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ }
  }
  let res;
  try {
    res = await fetch(BJ2_EDGE, {
      method: 'POST',
      headers: h,
      body: JSON.stringify(Object.assign({ aksi, token: tokenNow() || '' }, extra || {}))
    });
  } catch (e) {
    throw bj2Err('Tidak bisa menghubungi server. Cek koneksi internet kamu.');
  }
  if (res.status === 404) throw bj2Err('Fungsi Edge "bigjpg2" belum terpasang di Supabase (deploy supabase-functions/bigjpg2).');
  if (res.status === 401 || res.status === 403) throw bj2Err('Fungsi "bigjpg2" menolak: matikan "Enforce JWT Verification" di pengaturan fungsinya.');
  const j = await res.json().catch(() => null);
  if (!j) throw bj2Err('Balasan fungsi "bigjpg2" tidak terbaca.');
  return j;
}

function bj2ErrJ(j) {
  if (j.error === 'bigjpg_menolak') return 'Bigjpg menolak task: ' + (j.detail || 'tanpa keterangan') + '.';
  if (j.error === 'limit_tercapai') return j.detail || 'Limit antrean gratis Bigjpg tercapai. Coba beberapa saat lagi.';
  if (j.error === 'sign_gagal' || j.error === 'upload_storage_gagal') return 'Gagal mengunggah ke storage Bigjpg: ' + (j.detail || j.error);
  return BJ2_PESAN[j.error] || ('Bigjpg v2 bermasalah: ' + (j.detail || j.error));
}

function bj2Cleanup() {
  if (BJ2T.url) { URL.revokeObjectURL(BJ2T.url); BJ2T.url = ''; }
  if (BJ2T.resUrl) { URL.revokeObjectURL(BJ2T.resUrl); BJ2T.resUrl = ''; }
  BJ2T.file = null;
  BJ2T.dim = null;
}

window.addEventListener('hashchange', () => {
  if (location.hash !== '#bigjpg2') {
    bj2Cleanup();
    BJ2T.cancel = true;
  }
});

function bj2Busy(b) {
  BJ2T.busy = b;
  const g = $('#bj2Go'), s = $('#bj2Stop'), f = $('#bj2File');
  if (g) g.disabled = b || !BJ2T.file;
  if (s) s.hidden = !b;
  if (f) f.disabled = b;
}

function viewBigjpg2() {
  document.title = 'Upscaling Bigjpg v2';
  bj2Cleanup();
  BJ2T.cancel = true;
  BJ2T.busy = false;

  const own = isOwner();
  const sv = k => bj2Get(k);
  BJ2T.opt = {
    style: sv('style') === 'photo' ? 'photo' : 'art',
    x2: ['1', '2'].includes(sv('x2')) ? sv('x2') : '1',
    noise: ['-1', '0', '1', '2', '3'].includes(sv('noise')) ? sv('noise') : '-1',
    format: ['default', 'jpg', 'png', 'webp'].includes(sv('format')) ? sv('format') : 'default'
  };

  const seg = (id, arr, cur) =>
    `<div class="up-seg" id="${id}">${arr.map(([v, t]) =>
      `<button type="button" class="mini${String(v) === String(cur) ? ' on' : ''}" data-v="${v}">${t}</button>`
    ).join('')}</div>`;

  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Upscaling Bigjpg v2</h1>
    <p class="hint">Perbesar gambar pakai AI Bigjpg mode gratis (maks <b>5 MB</b> &amp; <b>3000×3000px</b>, format JPG / PNG / WebP). Hasil otomatis tersimpan di Riwayat browser. Perlu masuk akun Chat. Jangan tutup tab sampai selesai.</p>
    <section class="notice up-box">
      <div id="bj2Srv" class="bj-sisa">Status skrip server: memuat…</div>
      <label class="fld">Pilih gambar (maks 5 MB, maks 3000×3000px)<input type="file" id="bj2File" accept="image/jpeg,image/png,image/webp"></label>
      <div id="bj2Info" class="hint"></div>
      <div class="up-grp"><b>Gaya gambar</b>${seg('bj2Style', BJ2_STYLE, BJ2T.opt.style)}</div>
      <div class="up-grp"><b>Perbesar</b>${seg('bj2Sc', BJ2_SC, BJ2T.opt.x2)}</div>
      <div class="up-grp"><b>Kurangi noise</b>${seg('bj2Nz', BJ2_NZ, BJ2T.opt.noise)}</div>
      <div class="up-grp"><b>Format output</b>${seg('bj2Fmt', BJ2_FMT, BJ2T.opt.format)}</div>
      <div class="up-row">
        <button type="button" class="btn" id="bj2Go" disabled>▶ Upscale</button>
        <button type="button" class="mini" id="bj2Stop" hidden>■ Berhenti menunggu</button>
      </div>
      <div id="bj2St" class="note" aria-live="polite"></div>
      <div id="bj2Res"></div>
    </section>
    <section class="notice up-box"><h2>Riwayat Bigjpg</h2><div id="bj2Hist"></div></section>
    ${own ? `<section id="bj2Own"></section>` : ''}`;

  const segOn = (id, key) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => {
    if (BJ2T.busy) return;
    BJ2T.opt[key] = b.dataset.v;
    bj2Set(key, BJ2T.opt[key]);
    document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b));
  });
  segOn('bj2Style', 'style');
  segOn('bj2Sc', 'x2');
  segOn('bj2Nz', 'noise');
  segOn('bj2Fmt', 'format');

  $('#bj2File').onchange = e => bj2Pick(e.target.files && e.target.files[0]);
  $('#bj2Go').onclick = () => bj2Start();
  $('#bj2Stop').onclick = () => { BJ2T.cancel = true; };
  rwRender($('#bj2Hist'), 'Bigjpg');
  bj2Status();
  if (own) bj2Owner();
}

async function bj2Status() {
  const el = $('#bj2Srv');
  if (!el) return;
  try {
    const r = await rpc('bigjpg2_status', {});
    if (!r || typeof r.terpasang !== 'boolean') throw new Error('x');
    if (r.terpasang) {
      el.innerHTML = `Skrip Bigjpg v2: <b>Aktif di SQL Supabase</b> <span class="hint">(${esc(r.nama_file)} · ${bj2MB(r.ukuran || 0)})</span>`;
      el.classList.remove('bj-habis');
    } else {
      el.innerHTML = 'Skrip <b>bigjpgv2.js</b> belum diupload oleh Owner.';
      el.classList.add('bj-habis');
    }
  } catch (e) {
    el.textContent = 'Status skrip tidak bisa dibaca (jalankan bigjpg2-setup.sql di Supabase).';
  }
}

/* ---------- Panel Owner: upload file bigjpgv2.js ke SQL Supabase ---------- */
async function bj2Owner() {
  const box = $('#bj2Own');
  if (!box) return;
  box.innerHTML = '<section class="notice up-box"><h2>Panel Owner: Skrip bigjpgv2.js (SQL Supabase)</h2><p class="note">Memuat status…</p></section>';
  let st = { terpasang: false, nama_file: '', ukuran: 0, diubah: null };
  try {
    const r = await rpc('bigjpg2_status', {});
    if (r && typeof r.terpasang === 'boolean') st = r;
  } catch (e) {
    box.innerHTML = '<section class="notice up-box"><h2>Panel Owner: Skrip bigjpgv2.js (SQL Supabase)</h2><p class="err">Gagal memuat status. Jalankan <b>bigjpg2-setup.sql</b> di Supabase SQL Editor dulu.</p></section>';
    return;
  }

  const infoSt = st.terpasang
    ? `Terpasang: <b>${esc(st.nama_file)}</b> (${bj2MB(st.ukuran)}) · diperbarui ${st.diubah ? new Date(st.diubah).toLocaleString('id-ID') : '-'}`
    : 'Belum ada file JS yang tersimpan di SQL Supabase.';

  box.innerHTML = `<section class="notice up-box">
    <h2>Panel Owner: Skrip bigjpgv2.js (SQL Supabase)</h2>
    <p class="hint">Upload file <b>bigjpgv2.js</b> langsung ke database SQL Supabase. File dikunci dengan RLS sehingga pengunjung biasa tidak bisa melihat isi kodenya—hanya Edge Function <code>bigjpg2</code> di server yang membacanya.</p>
    <p class="bj-sisa">${infoSt}</p>
    <label class="fld">Pilih file JavaScript (<code>bigjpgv2.js</code>)<input type="file" id="bj2JsFile" accept=".js,text/javascript,application/javascript"></label>
    <div id="bj2JsPrev" class="hint"></div>
    <div class="up-row">
      <button type="button" class="btn" id="bj2JsSave" disabled>⬆ Upload &amp; Simpan ke SQL</button>
      ${st.terpasang ? '<button type="button" class="mini danger" id="bj2JsDel">Hapus dari SQL</button>' : ''}
    </div>
    <p class="err" id="bj2OwnErr" role="alert"></p>
    <p class="note" id="bj2OwnOk" aria-live="polite"></p>
  </section>`;

  let pickedFile = null;
  let pickedCode = '';

  $('#bj2JsFile').onchange = async e => {
    const f = e.target.files && e.target.files[0];
    pickedFile = null;
    pickedCode = '';
    $('#bj2JsSave').disabled = true;
    $('#bj2OwnErr').textContent = '';
    $('#bj2OwnOk').textContent = '';
    $('#bj2JsPrev').textContent = '';
    if (!f) return;
    if (!/\.js$/i.test(f.name)) {
      $('#bj2OwnErr').textContent = 'Pilih file berekstensi .js (misalnya bigjpgv2.js).';
      return;
    }
    if (f.size > 500000) {
      $('#bj2OwnErr').textContent = 'Ukuran file terlalu besar (maks 500 KB).';
      return;
    }
    try {
      const txt = await f.text();
      if (txt.length < 50) {
        $('#bj2OwnErr').textContent = 'Isi file JS terlalu pendek / kosong.';
        return;
      }
      pickedFile = f;
      pickedCode = txt;
      $('#bj2JsPrev').textContent = `Siap diupload: ${f.name} (${bj2MB(f.size)} · ${txt.length.toLocaleString('id-ID')} karakter)`;
      $('#bj2JsSave').disabled = false;
    } catch (err) {
      $('#bj2OwnErr').textContent = 'Gagal membaca file dari perangkat.';
    }
  };

  $('#bj2JsSave').onclick = async e => {
    if (!pickedFile || !pickedCode) return;
    const b = e.target;
    b.disabled = true;
    $('#bj2OwnErr').textContent = '';
    $('#bj2OwnOk').textContent = 'Menyimpan ke SQL Supabase…';
    try {
      const res = await rpc('bigjpg2_simpan', { p_nama: pickedFile.name, p_kode: pickedCode });
      if (!res || res.error) {
        const msg = res?.error === 'bukan_owner' ? 'Sesi Owner habis. Login Owner ulang.' : ('Gagal menyimpan: ' + (res?.error || 'unknown'));
        throw new Error(msg);
      }
      await bj2Owner();
      await bj2Status();
      const okEl = $('#bj2OwnOk');
      if (okEl) okEl.textContent = `Berhasil disimpan ✓ (${pickedFile.name} tersimpan aman di SQL Supabase).`;
    } catch (err) {
      b.disabled = false;
      $('#bj2OwnOk').textContent = '';
      $('#bj2OwnErr').textContent = err?.message || 'Gagal menyimpan ke SQL. Pastikan bigjpg2-setup.sql sudah dijalankan.';
    }
  };

  const delBtn = $('#bj2JsDel');
  if (delBtn) {
    delBtn.onclick = async e => {
      if (!(await konfirm('Hapus skrip bigjpgv2.js dari SQL Supabase? Fitur Upscaling Bigjpg v2 akan berhenti sampai diupload lagi.'))) return;
      const b = e.target;
      b.disabled = true;
      $('#bj2OwnErr').textContent = '';
      try {
        const res = await rpc('bigjpg2_hapus', {});
        if (!res || res.error) throw new Error(res?.error || 'gagal');
        await bj2Owner();
        await bj2Status();
      } catch (err) {
        b.disabled = false;
        $('#bj2OwnErr').textContent = 'Gagal menghapus dari SQL.';
      }
    };
  }
}

async function bj2Pick(f) {
  if (BJ2T.busy) return;
  bj2Cleanup();
  $('#bj2Go').disabled = true;
  $('#bj2Info').textContent = '';
  $('#bj2Res').innerHTML = '';
  bj2St('bj2St', '');
  if (!f) return;

  if (!bj2Ext(f.type)) {
    bj2St('bj2St', 'Hanya gambar JPG, PNG, atau WebP.');
    return;
  }
  if (f.size > BJ2_MAX_BYTES) {
    bj2St('bj2St', `Ukuran gambar ${bj2MB(f.size)} melebihi batas gratis Bigjpg (maks 5 MB).`);
    return;
  }

  const objUrl = URL.createObjectURL(f);
  try {
    const im = new Image();
    im.src = objUrl;
    await im.decode();
    const w = im.naturalWidth, h = im.naturalHeight;
    if (w > BJ2_MAX_DIM || h > BJ2_MAX_DIM) {
      URL.revokeObjectURL(objUrl);
      bj2St('bj2St', `Dimensi gambar ${w}×${h}px melebihi batas gratis Bigjpg (maks 3000×3000px).`);
      return;
    }
    BJ2T.url = objUrl;
    BJ2T.dim = { w, h };
    BJ2T.file = f;
    $('#bj2Info').innerHTML = `<img class="up-out" style="max-width:180px;max-height:140px" alt="Pratinjau" src="${BJ2T.url}"><br>${w}×${h}px · ${bj2MB(f.size)}`;
    $('#bj2Go').disabled = false;
  } catch (e) {
    URL.revokeObjectURL(objUrl);
    bj2St('bj2St', 'Gambar tidak bisa dibaca browser ini.');
  }
}

async function bj2Start() {
  if (BJ2T.busy || !BJ2T.file || !BJ2T.dim) return;
  if (!isOwner() && !chat) {
    if (typeof needLogin === 'function') needLogin('Masuk atau daftar dulu untuk memakai Upscaling Bigjpg v2.');
    bj2St('bj2St', 'Masuk akun Chat dulu.');
    return;
  }

  BJ2T.cancel = false;
  bj2Busy(true);
  $('#bj2Res').innerHTML = '';

  const f = BJ2T.file;
  const dim = BJ2T.dim;
  const opt = Object.assign({}, BJ2T.opt);

  try {
    bj2St('bj2St', '1/3 Mengunggah gambar (' + bj2MB(f.size) + ')…');
    const src = await upCdn(f, f.name || 'gambar.png', true);
    if (BJ2T.cancel) { bj2St('bj2St', 'Dihentikan.'); return; }

    bj2St('bj2St', '2/3 Sign upload & membuat task di Bigjpg…');
    const j = await bj2Call('upscale', {
      url: src,
      style: opt.style,
      x2: opt.x2,
      noise: opt.noise,
      format: opt.format,
      width: dim.w,
      height: dim.h,
      file_name: f.name || 'image.png'
    });
    if (j.error) throw bj2Err(bj2ErrJ(j));

    const fid = String(j.fid || '');
    const proxyUrl = j.proxyUrl || null;
    BJ2T.fid = fid;

    const t0 = Date.now();
    const timeoutMs = 180000;
    let pollCount = 0;

    for (;;) {
      if (BJ2T.cancel) {
        bj2St('bj2St', `Berhenti menunggu. Task FID ${fid} tetap berjalan di server Bigjpg.`);
        return;
      }
      if (Date.now() - t0 > timeoutMs) {
        throw bj2Err(`Timeout menunggu hasil upscale Bigjpg (FID: ${fid}).`);
      }

      bj2St('bj2St', `3/3 Bigjpg memproses (${Math.round((Date.now() - t0) / 1000)} dtk)… jangan tutup tab.`);
      await bj2Wait(3000);
      pollCount += 1;

      let st;
      try {
        st = await bj2Call('cek', { fid, proxyUrl, refresh: pollCount % 10 === 0 });
      } catch (e) {
        continue;
      }
      if (st.error) throw bj2Err(bj2ErrJ(st));

      if (st.task_status === 'success' && st.result_url) {
        await bj2Hasil(String(st.result_url), fid, opt);
        return;
      }
      if (st.task_status === 'error') {
        throw bj2Err(`Bigjpg gagal memproses gambar (FID: ${fid}).`);
      }
    }
  } catch (e) {
    bj2St('bj2St', '⚠ ' + (e && e.userMsg ? e.userMsg : 'Gagal: ' + (e && e.message || e)));
  } finally {
    bj2Busy(false);
  }
}

async function bj2Hasil(url, fid, opt) {
  bj2St('bj2St', 'Selesai ✓ Menyimpan ke browser…');
  const extFromUrl = (url.split('?')[0].match(/\.(png|jpe?g|webp)$/i) || [, ''])[1].toLowerCase().replace('jpeg', 'jpg');
  const ext = (opt.format !== 'default' ? opt.format : extFromUrl) || 'png';
  const sc = (BJ2_SC.find(s => s[0] === opt.x2) || [0, '2×'])[1];
  const nz = (BJ2_NZ.find(n => n[0] === opt.noise) || [0, 'Tanpa'])[1];
  const stLabel = opt.style === 'photo' ? 'foto' : 'ilustrasi';

  const box = $('#bj2Res');
  if (!box) return;

  const bindDelete = () => {
    const delBtn = $('#bj2Del');
    if (!delBtn) return;
    delBtn.onclick = async e => {
      const b = e.target;
      b.disabled = true;
      b.textContent = 'Menghapus…';
      try {
        const r = await bj2Call('hapus', { fid });
        b.textContent = r.error ? 'Gagal menghapus' : 'Terhapus di Bigjpg ✓';
      } catch (x) {
        b.textContent = 'Gagal menghapus';
      }
    };
  };

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('fetch_blocked');
    const blob = await res.blob();
    if (BJ2T.resUrl) URL.revokeObjectURL(BJ2T.resUrl);
    BJ2T.resUrl = URL.createObjectURL(blob);

    const kode = rwKode();
    const nama = `MochiLyn-Bigjpg-${kode}.${ext}`;
    box.innerHTML = `<img class="up-out" alt="Hasil Bigjpg" src="${BJ2T.resUrl}">
      <div class="up-row">
        <a class="btn" href="${BJ2T.resUrl}" download="${nama}">⬇ Unduh</a>
        <button type="button" class="mini" id="bj2Del">Hapus dari server Bigjpg</button>
      </div>
      <div id="bj2Sv" class="hint">Menyimpan ke riwayat…</div>`;
    bindDelete();

    const s = await rwSimpan('Bigjpg', blob, ext, { info: `v2, ${sc}, ${stLabel}, noise ${nz.toLowerCase()}` }, kode);
    const o = $('#bj2Sv');
    if (o) {
      o.textContent = s.pesan;
      rwTawar(o, s.rec, 'Bigjpg', $('#bj2Hist'));
    }
    rwRender($('#bj2Hist'), 'Bigjpg');
    bj2St('bj2St', 'Selesai ✓ Tersimpan di browser.');
  } catch (e) {
    box.innerHTML = `<img class="up-out" alt="Hasil Bigjpg" src="${esc(url)}" referrerpolicy="no-referrer">
      <div class="up-row">
        <a class="btn" href="${esc(url)}" target="_blank" rel="noopener" download>⬇ Unduh</a>
        <button type="button" class="mini" id="bj2Del">Hapus dari server Bigjpg</button>
      </div>
      <div class="hint">Link hasil Bigjpg: <a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a><br>Browser memblokir pengambilan otomatis ke Riwayat, silakan unduh lewat tombol di atas.</div>`;
    bindDelete();
    bj2St('bj2St', 'Selesai ✓ (unduh manual lewat tombol di atas).');
  }
}
