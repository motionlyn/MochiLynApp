/* ALIGHLYN (v78): menu Home "O", halaman #alighlyn.
   - Generator & Verifier akun Alight Motion Premium menggunakan skrip JS yang diupload Owner ke SQL Supabase (`alighlyn2_script` via alighlyn2-setup.sql).
   - Browser pengunjung biasa tidak pernah menerima isi kode JS tersebut; eksekusi dilakukan di server via Edge Function `alighlyn2`.
   Memakai: app, esc, $, cfg, isOwner, tokenNow, getToken, chat, needLogin, rpc (app.js / saldo.js). */
'use strict';

const A2_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/alighlyn2';

const A2_TABS = [
  ['gen', '⚡ Generate Akun'],
  ['bulk', '📦 Bulk Generate'],
  ['verif', '✉️ Verifikasi Email'],
  ['stats', '📊 Statistik']
];

const A2_STATE = {
  tab: 'gen',
  busy: false,
  status: null,
  lastRes: null
};

function a2SetStatus(msg, isErr = false) {
  const box = document.getElementById('a2StBox');
  const txt = document.getElementById('a2St');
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

const a2FmtSize = n => n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';

const A2_PESAN = {
  sesi_habis: 'Sesi habis. Masuk lagi ke akun Chat dulu.',
  akun_diblokir: 'Akun kamu sedang diblokir.',
  skrip_belum_diupload: 'Skrip JS AlighLyn v2 belum diupload oleh Owner di Panel Owner.',
  skrip_tidak_valid: 'Isi skrip di SQL tidak valid. Silakan upload ulang file JS di Panel Owner.',
  service_key_kosong: 'Edge Function alighlyn2 belum dikonfigurasi dengan benar (SUPABASE_SERVICE_ROLE_KEY).',
  database_gagal: 'Database bermasalah. Pastikan alighlyn2-setup.sql sudah dijalankan di Supabase.',
  email_tidak_valid: 'Alamat email tidak valid.',
  link_kosong: 'Magic link verifikasi tidak boleh kosong.',
  upstream_error: 'Server generator sedang sibuk atau rate-limit. Coba lagi sebentar.',
  gagal_koneksi: 'Gagal menghubungi server generator dari Supabase.',
  kuota_habis: 'Jatah hari ini habis (Member / Pro: 2 akun per hari). Editor ke atas tanpa batas. Coba lagi besok.'
};

const a2ErrMsg = j => A2_PESAN[j?.error] || (j?.detail ? String(j.detail) : (j?.error ? String(j.error) : 'Terjadi kesalahan. Coba lagi.'));

async function a2LoadStatus() {
  try {
    const r = await rpc('alighlyn2_status', {});
    if (r && typeof r === 'object') A2_STATE.status = r;
  } catch (e) {
    A2_STATE.status = { terpasang: false };
  }
  return A2_STATE.status;
}

async function a2Call(act, body = {}) {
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
    r = await fetch(A2_EDGE, {
      method: 'POST',
      headers: h,
      body: JSON.stringify(Object.assign({ act, token: (typeof tokenNow === 'function' ? tokenNow() : '') || '' }, body))
    });
  } catch (e) {
    throw new Error('Gagal terhubung ke Edge Function "alighlyn2" (' + (e && e.message ? e.message : 'network error') + '). Pastikan fungsi "alighlyn2" sudah di-deploy di Supabase.');
  }
  if (r.status === 404) throw new Error('Edge Function "alighlyn2" belum dipasang di Supabase (404).');
  if (r.status === 401 || r.status === 403) throw new Error('Edge Function "alighlyn2" menolak akses (401/403). Matikan "Enforce JWT Verification" di pengaturan fungsinya.');
  const raw = await r.text();
  let j = null;
  try { j = raw ? JSON.parse(raw) : null; } catch (e) { /* bukan JSON */ }
  if (!j) throw new Error('Balasan server tidak valid (HTTP ' + r.status + '): ' + raw.slice(0, 120));
  if (j.kuota) { A2_STATE.kuota = j.kuota; a2KuotaPaint(); }
  else if (j.error === 'kuota_habis') { A2_STATE.kuota = { unlimited: false, batas: j.batas || 2, sisa: j.sisa || 0 }; a2KuotaPaint(); }
  return j;
}

function a2KuotaPaint() {
  const el = document.getElementById('a2Kuota'); if (!el) return;
  const k = A2_STATE.kuota;
  if (!k) { el.textContent = ''; return; }
  el.innerHTML = k.unlimited
    ? '<b>✨ Jatah: tanpa batas</b> (Editor ke atas)'
    : `<b>Jatah hari ini: ${k.sisa} dari ${k.batas} akun tersisa</b> · Editor ke atas tanpa batas`;
  el.classList.toggle('al-kuota-habis', !k.unlimited && k.sisa <= 0);
}
async function a2KuotaLoad() {
  A2_STATE.kuota = null; a2KuotaPaint();
  if (!((typeof chat !== 'undefined' && chat) || isOwner())) { const el = document.getElementById('a2Kuota'); if (el) el.textContent = 'Masuk akun Chat dulu untuk memakai. Member / Pro: 2 akun per hari, Editor ke atas tanpa batas.'; return; }
  if (isOwner() && !(typeof tokenNow === 'function' && tokenNow())) { A2_STATE.kuota = { unlimited: true }; a2KuotaPaint(); return; }
  try { const r = await rpc('alighlyn2_kuota_saya', { p_token: (typeof tokenNow === 'function' ? tokenNow() : '') || '' }); if (r && r.ok) { A2_STATE.kuota = r; a2KuotaPaint(); } } catch (e) { /* abaikan */ }
}

function a2EnsureUser() {
  if ((typeof chat !== 'undefined' && chat) || isOwner()) return true;
  if (typeof needLogin === 'function') {
    needLogin('Masuk atau daftar akun Chat dulu untuk memakai AlighLyn v2.');
  }
  a2SetStatus('Silakan masuk atau daftar akun Chat terlebih dahulu untuk menggunakan fitur ini.', true);
  return false;
}

function a2CopyBtn(text, label = 'Salin') {
  return `<button type="button" class="mini al-cp" data-cp="${esc(String(text || ''))}">${esc(label)}</button>`;
}

function a2RenderAccountCard(d, idx = 0) {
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
      ${a2CopyBtn(email, '📋 Salin Email')}
      ${inbox ? `<a class="mini" href="${esc(inbox)}" target="_blank" rel="noopener noreferrer">📬 Buka Inbox</a>` : ''}
      ${cookie ? a2CopyBtn(cookie, '🍪 Salin Cookie') : ''}
      ${token ? a2CopyBtn(token, '🔑 Salin Token') : ''}
    </div>
  </div>`;
}

function a2RenderResult(box) {
  if (!box) return;
  const res = A2_STATE.lastRes;
  if (!res) { box.innerHTML = ''; return; }

  if (res.kind === 'single') {
    box.innerHTML = a2RenderAccountCard(res.data, 0);
  } else if (res.kind === 'bulk') {
    const list = Array.isArray(res.accounts) ? res.accounts : [];
    const okList = list.filter(x => x && x.email);
    const allEmails = okList.map(x => `${x.email}${x.orderId ? ' | ' + x.orderId : ''}`).join('\n');
    box.innerHTML = `<div class="up-row" style="margin-bottom:8px">
        <b style="flex:1">Berhasil ${okList.length} dari ${list.length} akun</b>
        ${allEmails ? a2CopyBtn(allEmails, '📋 Salin Semua') : ''}
      </div>
      <div class="al-list">${list.map((item, i) => a2RenderAccountCard(item, item.index || i + 1)).join('')}</div>`;
  } else if (res.kind === 'send') {
    const d = res.data || {};
    box.innerHTML = `<div class="al-card">
      <b>✔ Link Verifikasi Terkirim</b>
      <p class="hint" style="margin:6px 0">${esc(d.message || 'Cek kotak masuk email untuk menyalin magic link verifikasi.')}</p>
      <div class="al-actions">
        ${d.email ? a2CopyBtn(d.email, '📋 Salin Email') : ''}
        ${d.cookie ? a2CopyBtn(d.cookie, '🍪 Salin Cookie') : ''}
      </div>
    </div>`;
  } else if (res.kind === 'verify') {
    box.innerHTML = a2RenderAccountCard(res.data, 0);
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

function a2RenderBody() {
  const pane = document.getElementById('a2Pane');
  if (!pane) return;
  const t = A2_STATE.tab;

  if (t === 'gen') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Buat 1 akun Alight Motion Premium instan lengkap dengan link inbox sementara, Order ID, dan cookie sesi.</p>
      <label class="fld">Custom Order ID (opsional)<input id="a2OrderId" maxlength="60" placeholder="Kosongkan untuk otomatis" autocomplete="off"></label>
      <div class="row"><button type="button" class="btn" id="a2BtnGen">⚡ Generate Akun</button></div>`;
    document.getElementById('a2BtnGen').onclick = async () => {
      if (!a2EnsureUser()) return;
      const btn = document.getElementById('a2BtnGen');
      btn.disabled = true;
      btn.textContent = 'Memproses…';
      a2SetStatus('Sedang membuat akun Alight Motion Premium… harap tunggu.', false);
      try {
        const orderVal = (document.getElementById('a2OrderId')?.value || '').trim();
        const j = await a2Call('generate', { customOrderId: orderVal });
        if (!j.ok) {
          a2SetStatus('⚠ ' + a2ErrMsg(j), true);
          return;
        }
        A2_STATE.lastRes = { kind: 'single', data: j.data };
        a2RenderResult(document.getElementById('a2Res'));
        a2SetStatus('Selesai ✓ Akun berhasil dibuat.', false);
      } catch (e) {
        a2SetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
        btn.textContent = '⚡ Generate Akun';
      }
    };
  } else if (t === 'bulk') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Buat beberapa akun Alight Motion Premium sekaligus (maksimal 10 akun per proses).</p>
      <div class="up-row">
        <label class="fld">Jumlah akun (1–10)<input id="a2BulkCnt" type="number" min="1" max="10" value="3"></label>
        <label class="fld">Prefix Order ID (opsional)<input id="a2BulkPref" maxlength="40" placeholder="mis. MOCHI"></label>
      </div>
      <div class="row"><button type="button" class="btn" id="a2BtnBulk">📦 Generate Massal</button></div>`;
    document.getElementById('a2BtnBulk').onclick = async () => {
      if (!a2EnsureUser()) return;
      const btn = document.getElementById('a2BtnBulk');
      const count = Math.max(1, Math.min(parseInt(document.getElementById('a2BulkCnt')?.value || '1', 10) || 1, 10));
      btn.disabled = true;
      btn.textContent = 'Memproses…';
      a2SetStatus(`Memproses ${count} akun… harap tunggu sebentar.`, false);
      try {
        const prefVal = (document.getElementById('a2BulkPref')?.value || '').trim();
        const j = await a2Call('bulk', { count, prefix: prefVal });
        if (!j.ok) {
          a2SetStatus('⚠ ' + a2ErrMsg(j), true);
          return;
        }
        A2_STATE.lastRes = { kind: 'bulk', accounts: j.accounts || [] };
        a2RenderResult(document.getElementById('a2Res'));
        a2SetStatus('Selesai ✓ Proses bulk generate selesai.', false);
      } catch (e) {
        a2SetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
        btn.textContent = '📦 Generate Massal';
      }
    };
  } else if (t === 'verif') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Kirim link login ke email atau verifikasi Magic Link Alight Motion untuk mengaktifkan langganan.</p>
      <label class="fld">Alamat Email<input id="a2VerEmail" type="email" maxlength="120" placeholder="nama@domain.com" autocomplete="off"></label>
      <label class="fld">Magic Link Verifikasi (isi jika sudah dapat link dari inbox)<input id="a2VerLink" maxlength="600" placeholder="https://..." autocomplete="off"></label>
      <div class="up-row">
        <label class="fld">Cookie (opsional)<input id="a2VerCookie" maxlength="1000" placeholder="Opsional"></label>
        <label class="fld">Custom Order ID (opsional)<input id="a2VerOrder" maxlength="60" placeholder="Opsional"></label>
      </div>
      <div class="row">
        <button type="button" class="btn ghost" id="a2BtnSend">✉️ Kirim Link</button>
        <button type="button" class="btn" id="a2BtnVerify">✔ Verifikasi Link</button>
      </div>`;
    document.getElementById('a2BtnSend').onclick = async () => {
      if (!a2EnsureUser()) return;
      const btn = document.getElementById('a2BtnSend');
      btn.disabled = true;
      a2SetStatus('Mengirim link verifikasi ke email…', false);
      try {
        const j = await a2Call('send', {
          email: (document.getElementById('a2VerEmail')?.value || '').trim(),
          cookie: (document.getElementById('a2VerCookie')?.value || '').trim()
        });
        if (!j.ok) { a2SetStatus('⚠ ' + a2ErrMsg(j), true); return; }
        A2_STATE.lastRes = { kind: 'send', data: j.data };
        a2RenderResult(document.getElementById('a2Res'));
        a2SetStatus('Selesai ✓ Link verifikasi terkirim.', false);
      } catch (e) {
        a2SetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
      }
    };
    document.getElementById('a2BtnVerify').onclick = async () => {
      if (!a2EnsureUser()) return;
      const btn = document.getElementById('a2BtnVerify');
      btn.disabled = true;
      a2SetStatus('Memverifikasi magic link…', false);
      try {
        const j = await a2Call('verify', {
          email: (document.getElementById('a2VerEmail')?.value || '').trim(),
          magicLink: (document.getElementById('a2VerLink')?.value || '').trim(),
          cookie: (document.getElementById('a2VerCookie')?.value || '').trim(),
          customOrderId: (document.getElementById('a2VerOrder')?.value || '').trim()
        });
        if (!j.ok) { a2SetStatus('⚠ ' + a2ErrMsg(j), true); return; }
        A2_STATE.lastRes = { kind: 'verify', data: j.data };
        a2RenderResult(document.getElementById('a2Res'));
        a2SetStatus('Selesai ✓ Verifikasi berhasil.', false);
      } catch (e) {
        a2SetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
      }
    };
  } else if (t === 'stats') {
    pane.innerHTML = `<p class="hint" style="margin-top:0">Lihat statistik jumlah akun Alight Motion yang telah dibuat.</p>
      <div class="row"><button type="button" class="btn" id="a2BtnStats">📊 Muat Statistik</button></div>`;
    document.getElementById('a2BtnStats').onclick = async () => {
      const btn = document.getElementById('a2BtnStats');
      btn.disabled = true;
      a2SetStatus('Mengambil data statistik…', false);
      try {
        const j = await a2Call('stats');
        if (!j.ok) { a2SetStatus('⚠ ' + a2ErrMsg(j), true); return; }
        A2_STATE.lastRes = { kind: 'stats', data: j.data };
        a2RenderResult(document.getElementById('a2Res'));
        a2SetStatus('Selesai ✓', false);
      } catch (e) {
        a2SetStatus('⚠ ' + (e && e.message ? e.message : String(e)), true);
      } finally {
        btn.disabled = false;
      }
    };
  }
}

function a2RenderOwnerBox(st) {
  if (!isOwner()) return '';
  const ok = !!(st && st.terpasang);
  const info = ok
    ? `Terpasang: <b>${esc(st.nama_file || 'amprem.js')}</b> (${a2FmtSize(st.ukuran || 0)})`
    : 'Belum ada file JS terpasang di SQL Supabase.';
  return `<details class="notice al-own" open>
    <summary><b>Panel Owner · Upload Skrip JS ke Supabase SQL</b></summary>
    <p class="hint" id="a2OwnInfo" style="margin:6px 0">${info}</p>
    <label class="fld">Pilih file <code>.js</code> (tersimpan aman di tabel <code>alighlyn2_script</code>, tidak bisa dibaca pengunjung)
      <input type="file" id="a2JsFile" accept=".js,text/javascript,application/javascript">
    </label>
    <div class="row">
      <button type="button" class="btn" id="a2JsUp">⬆ Simpan JS ke SQL</button>
      ${ok ? '<button type="button" class="mini danger" id="a2JsDel">Hapus JS</button>' : ''}
    </div>
    <p class="err" id="a2OwnErr" role="alert"></p>
    <p class="hint" id="a2OwnOk" style="color:var(--accent);font-weight:700"></p>
  </details>`;
}

async function a2ViewGen(host) {
  host.innerHTML = `<p class="hint">Generator &amp; verifikasi akun Alight Motion Premium instan.</p>
    <div id="a2OwnWrap"></div>
    <section class="card al-box">
      <div class="al-tabs" id="a2Tabs">
        ${A2_TABS.map(([k, lbl]) => `<button type="button" class="mini${A2_STATE.tab === k ? ' on' : ''}" data-altab="${k}">${esc(lbl)}</button>`).join('')}
      </div>
      <div id="a2Kuota" class="hint al-kuota"></div>
      <div id="a2Pane" class="al-pane"></div>
      <div id="a2StBox" class="al-st-box" role="status" hidden><span id="a2St"></span></div>
      <div id="a2Res" class="al-res"></div>
    </section>`;

  // Render body & tabs immediately BEFORE awaiting network status so buttons are always clickable
  document.getElementById('a2Tabs').onclick = e => {
    const b = e.target.closest('button[data-altab]');
    if (!b) return;
    A2_STATE.tab = b.dataset.altab;
    document.getElementById('a2Tabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    a2SetStatus('');
    a2RenderBody();
  };

  a2RenderBody();
  a2RenderResult(document.getElementById('a2Res'));
  a2KuotaLoad();

  const bindOwner = () => {
    const upBtn = document.getElementById('a2JsUp');
    const delBtn = document.getElementById('a2JsDel');
    if (upBtn) {
      upBtn.onclick = async () => {
        const errEl = document.getElementById('a2OwnErr');
        const okEl = document.getElementById('a2OwnOk');
        errEl.textContent = '';
        if (okEl) okEl.textContent = '';
        const f = document.getElementById('a2JsFile')?.files?.[0];
        if (!f) { errEl.textContent = 'Pilih file .js terlebih dahulu.'; return; }
        if (f.size > 500000) { errEl.textContent = 'Ukuran file maksimal 500 KB.'; return; }
        upBtn.disabled = true;
        upBtn.textContent = 'Menyimpan…';
        try {
          const kode = await f.text();
          const r = await rpc('alighlyn2_simpan', { p_nama: f.name, p_kode: kode });
          if (r && r.error) {
            errEl.textContent = r.error === 'bukan_owner' ? 'Khusus Owner.' : 'Gagal menyimpan: ' + r.error;
          } else {
            const ns = await a2LoadStatus();
            document.getElementById('a2OwnWrap').innerHTML = a2RenderOwnerBox(ns);
            bindOwner();
            const o2 = document.getElementById('a2OwnOk');
            if (o2) o2.textContent = '✔ File JS berhasil disimpan ke Supabase SQL.';
            a2SetStatus('');
          }
        } catch (e) {
          errEl.textContent = 'Gagal menyimpan ke SQL: ' + (e && e.message ? e.message : 'Pastikan alighlyn2-setup.sql sudah dijalankan.');
        } finally {
          const b2 = document.getElementById('a2JsUp');
          if (b2) { b2.disabled = false; b2.textContent = '⬆ Simpan JS ke SQL'; }
        }
      };
    }
    if (delBtn) {
      delBtn.onclick = async () => {
        if (!(await konfirm('Hapus skrip AlighLyn v2 dari SQL Supabase?'))) return;
        delBtn.disabled = true;
        try {
          await rpc('alighlyn2_hapus', {});
          const ns = await a2LoadStatus();
          document.getElementById('a2OwnWrap').innerHTML = a2RenderOwnerBox(ns);
          bindOwner();
        } catch (e) {
          document.getElementById('a2OwnErr').textContent = 'Gagal menghapus: ' + (e && e.message ? e.message : e);
        }
      };
    }
  };

  if (isOwner()) {
    document.getElementById('a2OwnWrap').innerHTML = a2RenderOwnerBox({ terpasang: false });
    bindOwner();
  }

  const st = await a2LoadStatus();
  if (isOwner() && document.getElementById('a2OwnWrap')) {
    document.getElementById('a2OwnWrap').innerHTML = a2RenderOwnerBox(st);
    bindOwner();
  } else if (st && !st.terpasang) {
    a2SetStatus('⚠ Fitur ini belum aktif (skrip JS belum diupload oleh Owner).', true);
  }
}

function viewAlighlyn2() {
  document.title = 'AlighLyn v2 · Generator';
  app.innerHTML = `<a class="back" href="#">Menu utama</a>
    <h1>AlighLyn v2</h1>
    <div id="a2Main"></div>`;
  a2ViewGen(document.getElementById('a2Main'));
}
