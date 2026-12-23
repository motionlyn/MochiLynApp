/* ALIGHLYN (v78): menu Home "O", halaman #alighlyn.
   - Generator & Verifier akun Alight Motion Premium menggunakan skrip JS yang diupload Owner ke SQL Supabase (`alighlyn_script` via alighlyn-setup.sql).
   - Browser pengunjung biasa tidak pernah menerima isi kode JS tersebut; eksekusi dilakukan di server via Edge Function `alighlyn`.
   Memakai: app, esc, $, cfg, isOwner, tokenNow, getToken, chat, needLogin, rpc (app.js / saldo.js). */
'use strict';

const AL_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/alighlyn';

const AL_TABS = [
  ['gen', '⚡ Generate Akun'],
  ['bulk', '📦 Bulk Generate'],
  ['verif', '✉️ Verifikasi Email'],
  ['stats', '📊 Statistik']
];

const AL_STATE = {
  tab: 'gen',
  busy: false,
  status: null,
  lastRes: null
};

function alSetStatus(msg, isErr = false) {
  const box = document.getElementById('alStBox');
  const txt = document.getElementById('alSt');
  if (!box || !txt) return;
  if (!msg) {
    box.hidden = true;
    txt.textContent = '';
    box.classList.remove('al-st-err');
    return;
  }
  box.hidden = false;
  box.classList.toggle('al-st-err', !!isErr);
  txt.textContent = msg;
}

const alFmtSize = n => n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';

const AL_PESAN = {
  sesi_habis: 'Sesi habis. Masuk lagi ke akun Chat dulu.',
  akun_diblokir: 'Akun kamu sedang diblokir.',
  skrip_belum_diupload: 'Skrip JS AlighLyn belum diupload oleh Owner di Panel Owner.',
  skrip_tidak_valid: 'Isi skrip di SQL tidak valid. Silakan upload ulang file JS di Panel Owner.',
  service_key_kosong: 'Edge Function alighlyn belum dikonfigurasi dengan benar (SUPABASE_SERVICE_ROLE_KEY).',
  database_gagal: 'Database bermasalah. Pastikan alighlyn-setup.sql sudah dijalankan di Supabase.',
  email_tidak_valid: 'Alamat email tidak valid.',
  link_kosong: 'Magic link verifikasi tidak boleh kosong.',
  upstream_error: 'Server generator sedang sibuk atau rate-limit. Coba lagi sebentar.',
  gagal_koneksi: 'Gagal menghubungi server generator dari Supabase.',
  kuota_habis: 'Jatah hari ini habis (Member / Pro: 2 akun per hari). Editor ke atas tanpa batas. Coba lagi besok.'
};

const alErrMsg = j => AL_PESAN[j?.error] || (j?.detail ? String(j.detail) : (j?.error ? String(j.error) : 'Terjadi kesalahan. Coba lagi.'));

async function alLoadStatus() {
  try {
    const r = await rpc('alighlyn_status', {});
    if (r && typeof r === 'object') AL_STATE.status = r;
  } catch (e) {
    AL_STATE.status = { terpasang: false };
  }
  return AL_STATE.status;
}

async function alCall(act, body = {}) {
  if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
    throw new Error('Konfigurasi Supabase (config.js) belum lengkap.');
  }
  const h = {
    apikey: cfg.SUPABASE_ANON_KEY,
    'Content-Type': 'application/json'
  };
  if (isOwner() && typeof getToken === 'function') {
    try {
      const t = await getToken();
      if (t) h.Authorization = 'Bearer ' + t;
    } catch (e) { /* lanjut */ }
  }
  let r;
  try {
    r = await fetch(AL_EDGE, {
      method: 'POST',
      headers: h,
      body: JSON.stringify(Object.assign({ act, token: (typeof tokenNow === 'function' ? tokenNow() : '') || '' }, body))
    });
  } catch (e) {
    throw new Error('Gagal terhubung ke Edge Function "alighlyn" (' + (e && e.message ? e.message : 'network error') + '). Pastikan fungsi "alighlyn" sudah di-deploy di Supabase.');
  }
  if (r.status === 404) throw new Error('Edge Function "alighlyn" belum dipasang di Supabase (404).');
  if (r.status === 401 || r.status === 403) throw new Error('Edge Function "alighlyn" menolak akses (401/403). Matikan "Enforce JWT Verification" di pengaturan fungsinya.');
  const raw = await r.text();
  let j = null;
  try { j = raw ? JSON.parse(raw) : null; } catch (e) { /* bukan JSON */ }
  if (!j) throw new Error('Balasan server tidak valid (HTTP ' + r.status + '): ' + raw.slice(0, 120));
  if (j.kuota) { AL_STATE.kuota = j.kuota; alKuotaPaint(); }
  else if (j.error === 'kuota_habis') { AL_STATE.kuota = { unlimited: false, batas: j.batas || 2, sisa: j.sisa || 0 }; alKuotaPaint(); }
  return j;
}

function alKuotaPaint() {
  const el = document.getElementById('alKuota'); if (!el) return;
  const k = AL_STATE.kuota;
  if (!k) { el.textContent = ''; return; }
  el.innerHTML = k.unlimited
    ? '<b>✨ Jatah: tanpa batas</b> (Editor ke atas)'
    : `<b>Jatah hari ini: ${k.sisa} dari ${k.batas} akun tersisa</b> · Editor ke atas tanpa batas`;
  el.classList.toggle('al-kuota-habis', !k.unlimited && k.sisa <= 0);
}
async function alKuotaLoad() {
  AL_STATE.kuota = null; alKuotaPaint();
  if (!((typeof chat !== 'undefined' && chat) || isOwner())) { const el = document.getElementById('alKuota'); if (el) el.textContent = 'Masuk akun Chat dulu untuk memakai. Member / Pro: 2 akun per hari, Editor ke atas tanpa batas.'; return; }
  if (isOwner() && !(typeof tokenNow === 'function' && tokenNow())) { AL_STATE.kuota = { unlimited: true }; alKuotaPaint(); return; }
  try { const r = await rpc('alighlyn_kuota_saya', { p_token: (typeof tokenNow === 'function' ? tokenNow() : '') || '' }); if (r && r.ok) { AL_STATE.kuota = r; alKuotaPaint(); } } catch (e) { /* abaikan */ }
}

function alEnsureUser() {
  if ((typeof chat !== 'undefined' && chat) || isOwner()) return true;
  if (typeof needLogin === 'function') {
    needLogin('Masuk atau daftar akun Chat dulu untuk memakai AlighLyn.');
  }
  alSetStatus('Silakan masuk atau daftar akun Chat terlebih dahulu untuk menggunakan fitur ini.', true);
  return false;
}

function alCopyBtn(text, label = 'Salin') {
  return `<button type="button" class="mini al-cp" data-cp="${esc(String(text || ''))}">${esc(label)}</button>`;
}

function alRenderAccountCard(d, idx = 0) {
  if (!d) return '';
  if (d.status === false && d.error) {
    return `<div class="al-card al-card-err"><b>#${idx || 1} Gagal</b><p class="err" style="margin:4px 0 0">${esc(d.error)}</p></div>`;
  }
  const email = d.email || '-';
  const tier = d.tier || d.planName || d.membershipStatus || 'Premium';
  const orderId = d.orderId || '-';
  const validUntil = d.validUntil || '-';
  const inbox = d.inboxLink || '';
  const cookie = d.cookie || '';
  const token = d.idToken || '';

  return `<div class="al-card">
    <div class="al-card-hd">
      <b>${idx ? `#${idx} · ` : ''}${esc(email)}</b>
      <span class="al-badge">${esc(tier)}</span>
    </div>
    <div class="al-grid">
      <div><small>Order ID</small><code>${esc(orderId)}</code></div>
      <div><small>Aktif Sampai</small><span>${esc(validUntil)}</span></div>
    </div>
    <div class="al-actions">
      ${alCopyBtn(email, '📋 Salin Email')}
      ${inbox ? `<a class="mini" href="${esc(inbox)}" target="_blank" rel="noopener noreferrer">📬 Buka Inbox</a>` : ''}
      ${cookie ? alCopyBtn(cookie, '🍪 Salin Cookie') : ''}
      ${token ? alCopyBtn(token, '🔑 Salin Token') : ''}
    </div>
  </div>`;
}

function alRenderResult(box) {
  if (!box) return;
  const res = AL_STATE.lastRes;
  if (!res) { box.innerHTML = ''; return; }

  if (res.kind === 'single') {
    box.innerHTML = alRenderAccountCard(res.data, 0);
  } else if (res.kind === 'bulk') {
    const list = Array.isArray(res.accounts) ? res.accounts : [];
    const okList = list.filter(x => x && x.email);
    const allEmails = okList.map(x => `${x.email}${x.orderId ? ' | ' + x.orderId : ''}`).join('\n');
    box.innerHTML = `<div class="up-row" style="margin-bottom:8px">
        <b style="flex:1">Berhasil ${okList.length} dari ${list.length} akun</b>
        ${allEmails ? alCopyBtn(allEmails, '📋 Salin Semua') : ''}
      </div>
      <div class="al-list">${list.map((item, i) => alRenderAccountCard(item, item.index || i + 1)).join('')}</div>`;
  } else if (res.kind === 'send') {
    const d = res.data || {};
    box.innerHTML = `<div class="al-card">
      <b>✔ Link Verifikasi Terkirim</b>
      <p class="hint" style="margin:6px 0">${esc(d.message || 'Cek kotak masuk email untuk menyalin magic link verifikasi.')}</p>
      <div class="al-actions">
        ${d.email ? alCopyBtn(d.email, '📋 Salin Email') : ''}
        ${d.cookie ? alCopyBtn(d.cookie, '🍪 Salin Cookie') : ''}
      </div>
    </div>`;
  } else if (res.kind === 'verify') {
    box.innerHTML = alRenderAccountCard(res.data, 0);
  } else if (res.kind === 'stats') {
    const d = res.data || {};
    box.innerHTML = `<div class="al-card">
      <div class="al-grid">
        <div><small>Total Akun Dibuat</small><b style="font-size:1.2rem">${esc(String(d.total ?? 0))}</b></div>
        <div><small>Dibuat Hari Ini</small><b style="font-size:1.2rem">${esc(String(d.today ?? 0))}</b></div>
      </div>
    </div>`;
  }

  box.querySelectorAll('button[data-cp]').forEach(btn => {
    btn.onclick = async () => {
      const orig = btn.textContent;
      try {
        await navigator.clipboard.writeText(btn.dataset.cp || '');
        btn.textContent = '✔ Tersalin';
        setTimeout(() => { btn.textContent = orig; }, 1800);
      } catch (e) {
        prompt('Salin teks berikut:', btn.dataset.cp || '');
      }
    };
  });
}

function alRenderBody() {
  const pane = document.getElementById('alPane');
  if (!pane) return;
  const t = AL_STATE.tab;

  if (t === 'gen') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Buat 1 akun Alight Motion Premium instan lengkap dengan link inbox sementara, Order ID, dan cookie sesi.</p>
      <label class="fld">Custom Order ID (opsional)<input id="alOrderId" maxlength="60" placeholder="Kosongkan untuk otomatis" autocomplete="off"></label>
      <div class="row"><button type="button" class="btn" id="alBtnGen">⚡ Generate Akun</button></div>`;
    document.getElementById('alBtnGen').onclick = async () => {
      if (!alEnsureUser()) return;
      const btn = document.getElementById('alBtnGen');
      btn.disabled = true;
      btn.textContent = 'Memproses…';
      alSetStatus('Sedang membuat akun Alight Motion Premium… harap tunggu.', false);
      try {
        const orderVal = (document.getElementById('alOrderId')?.value || '').trim();
        const j = await alCall('generate', { customOrderId: orderVal });
        if (!j.ok) {
          alSetStatus('⚠ ' + alErrMsg(j), true);
          return;
        }
        AL_STATE.lastRes = { kind: 'single', data: j.data };
        alRenderResult(document.getElementById('alRes'));
        alSetStatus('Selesai ✓ Akun berhasil dibuat.', false);
      } catch (e) {
        alSetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
        btn.textContent = '⚡ Generate Akun';
      }
    };
  } else if (t === 'bulk') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Buat beberapa akun Alight Motion Premium sekaligus (maksimal 10 akun per proses).</p>
      <div class="up-row">
        <label class="fld">Jumlah akun (1–10)<input id="alBulkCnt" type="number" min="1" max="10" value="3"></label>
        <label class="fld">Prefix Order ID (opsional)<input id="alBulkPref" maxlength="40" placeholder="mis. MOCHI"></label>
      </div>
      <div class="row"><button type="button" class="btn" id="alBtnBulk">📦 Generate Massal</button></div>`;
    document.getElementById('alBtnBulk').onclick = async () => {
      if (!alEnsureUser()) return;
      const btn = document.getElementById('alBtnBulk');
      const count = Math.max(1, Math.min(parseInt(document.getElementById('alBulkCnt')?.value || '1', 10) || 1, 10));
      btn.disabled = true;
      btn.textContent = 'Memproses…';
      alSetStatus(`Memproses ${count} akun… harap tunggu sebentar.`, false);
      try {
        const prefVal = (document.getElementById('alBulkPref')?.value || '').trim();
        const j = await alCall('bulk', { count, prefix: prefVal });
        if (!j.ok) {
          alSetStatus('⚠ ' + alErrMsg(j), true);
          return;
        }
        AL_STATE.lastRes = { kind: 'bulk', accounts: j.accounts || [] };
        alRenderResult(document.getElementById('alRes'));
        alSetStatus('Selesai ✓ Proses bulk generate selesai.', false);
      } catch (e) {
        alSetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
        btn.textContent = '📦 Generate Massal';
      }
    };
  } else if (t === 'verif') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Kirim link login ke email atau verifikasi Magic Link Alight Motion untuk mengaktifkan langganan.</p>
      <label class="fld">Alamat Email<input id="alVerEmail" type="email" maxlength="120" placeholder="nama@domain.com" autocomplete="off"></label>
      <label class="fld">Magic Link Verifikasi (isi jika sudah dapat link dari inbox)<input id="alVerLink" maxlength="600" placeholder="https://..." autocomplete="off"></label>
      <div class="up-row">
        <label class="fld">Cookie (opsional)<input id="alVerCookie" maxlength="1000" placeholder="Opsional"></label>
        <label class="fld">Custom Order ID (opsional)<input id="alVerOrder" maxlength="60" placeholder="Opsional"></label>
      </div>
      <div class="row">
        <button type="button" class="btn ghost" id="alBtnSend">✉️ Kirim Link</button>
        <button type="button" class="btn" id="alBtnVerify">✔ Verifikasi Link</button>
      </div>`;
    document.getElementById('alBtnSend').onclick = async () => {
      if (!alEnsureUser()) return;
      const btn = document.getElementById('alBtnSend');
      btn.disabled = true;
      alSetStatus('Mengirim link verifikasi ke email…', false);
      try {
        const j = await alCall('send', {
          email: (document.getElementById('alVerEmail')?.value || '').trim(),
          cookie: (document.getElementById('alVerCookie')?.value || '').trim()
        });
        if (!j.ok) { alSetStatus('⚠ ' + alErrMsg(j), true); return; }
        AL_STATE.lastRes = { kind: 'send', data: j.data };
        alRenderResult(document.getElementById('alRes'));
        alSetStatus('Selesai ✓ Link verifikasi terkirim.', false);
      } catch (e) {
        alSetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
      }
    };
    document.getElementById('alBtnVerify').onclick = async () => {
      if (!alEnsureUser()) return;
      const btn = document.getElementById('alBtnVerify');
      btn.disabled = true;
      alSetStatus('Memverifikasi magic link…', false);
      try {
        const j = await alCall('verify', {
          email: (document.getElementById('alVerEmail')?.value || '').trim(),
          magicLink: (document.getElementById('alVerLink')?.value || '').trim(),
          cookie: (document.getElementById('alVerCookie')?.value || '').trim(),
          customOrderId: (document.getElementById('alVerOrder')?.value || '').trim()
        });
        if (!j.ok) { alSetStatus('⚠ ' + alErrMsg(j), true); return; }
        AL_STATE.lastRes = { kind: 'verify', data: j.data };
        alRenderResult(document.getElementById('alRes'));
        alSetStatus('Selesai ✓ Verifikasi berhasil.', false);
      } catch (e) {
        alSetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
      }
    };
  } else if (t === 'stats') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Lihat statistik jumlah akun Alight Motion yang telah dibuat.</p>
      <div class="row"><button type="button" class="btn" id="alBtnStats">📊 Muat Statistik</button></div>`;
    document.getElementById('alBtnStats').onclick = async () => {
      const btn = document.getElementById('alBtnStats');
      btn.disabled = true;
      alSetStatus('Mengambil data statistik…', false);
      try {
        const j = await alCall('stats');
        if (!j.ok) { alSetStatus('⚠ ' + alErrMsg(j), true); return; }
        AL_STATE.lastRes = { kind: 'stats', data: j.data };
        alRenderResult(document.getElementById('alRes'));
        alSetStatus('Selesai ✓', false);
      } catch (e) {
        alSetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
      }
    };
  }
}

function alRenderOwnerBox(st) {
  if (!isOwner()) return '';
  const ok = !!(st && st.terpasang);
  const info = ok
    ? `Terpasang: <b>${esc(st.nama_file || 'amprem.js')}</b> (${alFmtSize(st.ukuran || 0)})`
    : 'Belum ada file JS terpasang di SQL Supabase.';
  return `<details class="notice al-own" open>
    <summary><b>Panel Owner · Upload Skrip JS ke Supabase SQL</b></summary>
    <p class="hint" id="alOwnInfo" style="margin:6px 0">${info}</p>
    <label class="fld">Pilih file <code>.js</code> (tersimpan aman di tabel <code>alighlyn_script</code>, tidak bisa dibaca pengunjung)
      <input type="file" id="alJsFile" accept=".js,text/javascript,application/javascript">
    </label>
    <div class="row">
      <button type="button" class="btn" id="alJsUp">⬆ Simpan JS ke SQL</button>
      ${ok ? '<button type="button" class="mini danger" id="alJsDel">Hapus JS</button>' : ''}
    </div>
    <p class="err" id="alOwnErr" role="alert"></p>
    <p class="hint" id="alOwnOk" style="color:var(--accent);font-weight:700"></p>
  </details>`;
}

async function viewAlighlyn() {
  document.title = 'AlighLyn · Alight Motion Premium';
  app.innerHTML = `<a class="back" href="#">Menu utama</a>
    <h1>AlighLyn</h1>
    <p class="hint">Generator &amp; verifikasi akun Alight Motion Premium instan.</p>
    <div id="alOwnWrap"></div>
    <section class="card al-box">
      <div class="al-tabs" id="alTabs">
        ${AL_TABS.map(([k, lbl]) => `<button type="button" class="mini${AL_STATE.tab === k ? ' on' : ''}" data-altab="${k}">${esc(lbl)}</button>`).join('')}
      </div>
      <div id="alKuota" class="hint al-kuota"></div>
      <div id="alPane" class="al-pane"></div>
      <div id="alStBox" class="al-st-box" role="status" hidden><span id="alSt"></span></div>
      <div id="alRes" class="al-res"></div>
    </section>`;

  // Render body & tabs immediately BEFORE awaiting network status so buttons are always clickable
  document.getElementById('alTabs').onclick = e => {
    const b = e.target.closest('button[data-altab]');
    if (!b) return;
    AL_STATE.tab = b.dataset.altab;
    document.getElementById('alTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    alSetStatus('');
    alRenderBody();
  };

  alRenderBody();
  alRenderResult(document.getElementById('alRes'));
  alKuotaLoad();

  const bindOwner = () => {
    const upBtn = document.getElementById('alJsUp');
    const delBtn = document.getElementById('alJsDel');
    if (upBtn) {
      upBtn.onclick = async () => {
        const errEl = document.getElementById('alOwnErr');
        const okEl = document.getElementById('alOwnOk');
        errEl.textContent = '';
        if (okEl) okEl.textContent = '';
        const f = document.getElementById('alJsFile')?.files?.[0];
        if (!f) { errEl.textContent = 'Pilih file .js terlebih dahulu.'; return; }
        if (f.size > 500000) { errEl.textContent = 'Ukuran file maksimal 500 KB.'; return; }
        upBtn.disabled = true;
        upBtn.textContent = 'Menyimpan…';
        try {
          const kode = await f.text();
          const r = await rpc('alighlyn_simpan', { p_nama: f.name, p_kode: kode });
          if (r && r.error) {
            errEl.textContent = r.error === 'bukan_owner' ? 'Khusus Owner.' : 'Gagal menyimpan: ' + r.error;
          } else {
            const ns = await alLoadStatus();
            document.getElementById('alOwnWrap').innerHTML = alRenderOwnerBox(ns);
            bindOwner();
            const o2 = document.getElementById('alOwnOk');
            if (o2) o2.textContent = '✔ File JS berhasil disimpan ke Supabase SQL.';
            alSetStatus('');
          }
        } catch (e) {
          errEl.textContent = 'Gagal menyimpan ke SQL: ' + (e && e.message ? e.message : 'Pastikan alighlyn-setup.sql sudah dijalankan.');
        } finally {
          const b2 = document.getElementById('alJsUp');
          if (b2) { b2.disabled = false; b2.textContent = '⬆ Simpan JS ke SQL'; }
        }
      };
    }
    if (delBtn) {
      delBtn.onclick = async () => {
        if (!(await konfirm('Hapus skrip AlighLyn dari SQL Supabase?'))) return;
        delBtn.disabled = true;
        try {
          await rpc('alighlyn_hapus', {});
          const ns = await alLoadStatus();
          document.getElementById('alOwnWrap').innerHTML = alRenderOwnerBox(ns);
          bindOwner();
        } catch (e) {
          document.getElementById('alOwnErr').textContent = 'Gagal menghapus: ' + (e && e.message ? e.message : e);
        }
      };
    }
  };

  if (isOwner()) {
    document.getElementById('alOwnWrap').innerHTML = alRenderOwnerBox({ terpasang: false });
    bindOwner();
  }

  const st = await alLoadStatus();
  if (isOwner() && document.getElementById('alOwnWrap')) {
    document.getElementById('alOwnWrap').innerHTML = alRenderOwnerBox(st);
    bindOwner();
  } else if (st && !st.terpasang) {
    alSetStatus('⚠ Fitur ini belum aktif (skrip JS belum diupload oleh Owner).', true);
  }
}
