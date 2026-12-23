/* API REST MOCHILYN (v249): halaman #apirest (☰ > API REST). Buat / buat ulang / hapus API key (mochilynkey + 32 karakter acak, 1 akun Chat = 1 kunci), lihat pemakaian (bawaan 64 proses per 24 jam) dan contoh pemakaian REST untuk MochiDown, Real-ESRGAN, MochiHD-Video.
   Pintu masuk REST = Edge Function "mochilyn-api" (supabase-functions/mochilyn-api/index.ts). SQL: api-setup.sql. Kunci polos hanya tampil sekali saat dibuat (di database hanya hash-nya).
   Memakai: app, esc, $, rpc, tokenNow, chat, isOwner, needLogin (app.js / saldo.js), konfirm (dialog.js). */
'use strict';

const APR = { tok: 0, st: null, key: '', msgT: 0, ownTok: 0 };
const APR_ERR = { belum_masuk: 'Masuk dulu dengan akun Chat.', api_ditutup: 'API sedang ditutup oleh Owner.', bukan_owner: 'Hanya Owner.', batas_tidak_valid: 'Batas harus 1 - 5000.', diblokir: 'Akunmu sedang diblokir sementara.' };
const aprNet = e => { const t = String((e && e.message) || e); return /api_saya|api_buat|api_hapus|api_owner|PGRST202|Could not find the function|404/.test(t) ? 'Fungsi database belum ada. Jalankan api-setup.sql di Supabase (SQL Editor).' : 'Koneksi bermasalah: ' + t.slice(0, 120); };
const aprAktif = () => location.hash === '#apirest';
const aprLangsung = () => ((window.APP_CONFIG || {}).SUPABASE_URL || '') + '/functions/v1/mochilyn-api';
const aprBase = () => String((window.APP_CONFIG || {}).API_BASE_URL || '').trim().replace(/\/+$/, '') || aprLangsung();
function aprMsg(t, bad) { const el = $('#aprMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; clearTimeout(APR.msgT); if (t) APR.msgT = setTimeout(() => { const e = $('#aprMsg'); if (e && e.textContent === t) e.textContent = ''; }, 9000); }
const aprSalin = async (t, btn) => { try { await navigator.clipboard.writeText(t); if (btn) { const o = btn.textContent; btn.textContent = 'Tersalin ✓'; setTimeout(() => { btn.textContent = o; }, 2000); } } catch (e) { prompt('Salin:', t); } };

function viewApiRest() {
  document.title = 'API REST – MochiLyn';
  APR.tok++; APR.st = null; APR.key = '';
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>API REST</h1>
  <p class="hint">Pakai MochiDown, Real-ESRGAN, dan MochiHD-Video dari skrip / aplikasi / bot-mu sendiri lewat HTTP. Satu akun Chat = satu API key, dan setiap key dibatasi <b id="aprBatasT">64</b> proses per 24 jam (semua layanan digabung). Pemakaian lewat API juga mengikuti aturan layanannya di website (jatah, ukuran, durasi, antrean).</p>
  <section class="notice up-box" id="aprKey"><p class="hint">Memuat…</p></section>
  <p id="aprMsg" class="hint" aria-live="polite"></p>
  <section class="notice up-box"><h2>Cara pakai</h2><div id="aprDoc"></div></section>
  <div id="aprOwn"></div>`;
  aprDoc(); aprLoad(APR.tok); if (isOwner()) aprOwnInit();
}
async function aprLoad(my) {
  if (my !== APR.tok || !aprAktif()) return;
  const box = $('#aprKey'); if (!box) return;
  if (!chat) { box.innerHTML = `<p class="hint">${isOwner() ? 'API key dibuat per akun Chat. Mode Owner tidak punya akun Chat: masuk dengan akun Chat biasa untuk membuat key.' : 'Masuk atau daftar akun Chat dulu untuk membuat API key.'}</p><div class="up-row"><button type="button" class="btn" id="aprLogin">Masuk / daftar</button></div>`; $('#aprLogin').onclick = () => needLogin('Masuk atau daftar dulu untuk membuat API key.'); return; }
  try { APR.st = await rpc('api_saya', { p_token: tokenNow() }); } catch (e) { box.innerHTML = '<p class="err">' + esc(aprNet(e)) + '</p>'; return; }
  if (my !== APR.tok) return; aprPaint();
}
function aprPaint() {
  const s = APR.st, box = $('#aprKey'); if (!s || !box) return;
  const bt = $('#aprBatasT'); if (bt) bt.textContent = s.batas;
  if (!s.masuk) { box.innerHTML = '<p class="hint">Sesi Chat tidak valid. Masuk lagi.</p>'; return; }
  const pct = Math.min(100, Math.round((s.terpakai || 0) / Math.max(1, s.batas) * 100));
  let h = '';
  if (!s.aktif) h += '<p class="err">API sedang ditutup oleh Owner. Key yang sudah ada tidak bisa dipakai sampai dibuka lagi.</p>';
  if (APR.key) {
    h += `<p><b>API key-mu</b> (hanya tampil sekali, salin sekarang):</p><pre class="md-log esr-env" id="aprKeyTxt">${esc(APR.key)}</pre><div class="up-row"><button type="button" class="btn" id="aprCp">Salin key</button></div><p class="hint">Jangan dibagikan / di-screenshot. Kalau bocor, tekan "Buat ulang": key lama langsung mati.</p>`;
  } else if (s.ada) {
    h += `<p><b>API key:</b> <code>${esc(s.awalan || 'mochilynkey')}…</code> <span class="hint">(dibuat ${esc(new Date(s.dibuat).toLocaleString('id-ID'))}${s.terakhir ? ' · terakhir dipakai ' + esc(new Date(s.terakhir).toLocaleString('id-ID')) : ' · belum pernah dipakai'})</span></p><p class="hint">Key lengkap tidak disimpan di server, jadi tidak bisa ditampilkan lagi. Lupa? Tekan "Buat ulang" (key lama mati).</p>`;
  } else h += '<p class="hint">Kamu belum punya API key.</p>';
  h += `<p class="hint">Pemakaian 24 jam terakhir: <b>${s.terpakai}/${s.batas}</b>${s.ulang_menit ? ` · jatah habis, pulih ± ${s.ulang_menit} menit lagi` : ''}</p><progress class="esr-pg" max="100" value="${pct}"></progress>
  <div class="up-row"><button type="button" class="btn" id="aprBuat">${s.ada ? 'Buat ulang key' : 'Buat API key'}</button>${s.ada ? '<button type="button" class="mini" id="aprHapus">Hapus key</button>' : ''}<button type="button" class="mini" id="aprSegar">Segarkan</button></div>`;
  box.innerHTML = h;
  const cp = $('#aprCp'); if (cp) cp.onclick = () => aprSalin(APR.key, cp);
  $('#aprSegar').onclick = () => aprLoad(APR.tok);
  $('#aprBuat').onclick = async () => {
    if (s.ada && !(await konfirm('Buat ulang key? Key lama langsung tidak berlaku, skrip yang memakainya harus diganti.', { ya: 'Buat ulang' }))) return;
    try {
      const r = await rpc('api_buat', { p_token: tokenNow() });
      if (r.error) return aprMsg(r.error === 'diblokir' ? `Akunmu diblokir sementara (sisa ± ${r.sisa} menit).` : (APR_ERR[r.error] || r.error), true);
      APR.key = r.key; aprDoc(); await aprLoad(APR.tok); aprMsg('Key dibuat. Salin sekarang, tidak akan tampil lagi.');
    } catch (e) { aprMsg(aprNet(e), true); }
  };
  const hp = $('#aprHapus'); if (hp) hp.onclick = async () => {
    if (!(await konfirm('Hapus API key? Skrip yang memakainya berhenti bekerja.', { ya: 'Hapus' }))) return;
    try { const r = await rpc('api_hapus', { p_token: tokenNow() }); if (r.error) return aprMsg(APR_ERR[r.error] || r.error, true); APR.key = ''; aprDoc(); await aprLoad(APR.tok); aprMsg('Key dihapus.'); } catch (e) { aprMsg(aprNet(e), true); }
  };
}

/* ---------- dokumentasi ---------- */
function aprDoc() {
  const el = $('#aprDoc'); if (!el) return;
  const B = aprBase(), K = APR.key || 'mochilynkeyXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX';
  const blok = (judul, ket, kode) => `<details class="apr-det"><summary><b>${esc(judul)}</b></summary>${ket ? '<p class="hint">' + ket + '</p>' : ''}<pre class="apr-code">${esc(kode)}</pre><div class="up-row"><button type="button" class="mini" data-apr-cp>Salin contoh</button></div></details>`;
  el.innerHTML = `<p class="hint">Ketuk judul di bawah untuk membuka contoh.</p><p class="hint">Alamat dasar: <code>${esc(B)}</code>${B !== aprLangsung() ? `<br><span class="hint">Alamat langsung (cadangan, selalu jalan): <code>${esc(aprLangsung())}</code></span>` : ''}<br>Kirim key di header <code>Authorization: Bearer mochilynkey…</code> (atau <code>X-API-Key</code>). Semua balasan JSON. Mengirim proses ⇒ balasan <code>202</code> berisi <code>id</code>; cek hasilnya dengan GET ke id itu sampai <code>selesai: true</code> (jalankan tiap 3 – 5 detik).</p>
  ${blok('Cek sisa jatah & batalkan proses', '', `curl -H "Authorization: Bearer ${K}" \\\n  ${B}/v1/usage\n\ncurl -X DELETE -H "Authorization: Bearer ${K}" \\\n  ${B}/v1/esrgan/678`)}
  ${blok('MochiDown (unduh video / audio dari link)', 'Body: <code>url</code> (wajib), <code>tipe</code> = video | audio, <code>h</code> = tinggi video (144 – 4320, 0 = terbaik), <code>fmt</code> = mp3 | m4a | asli (audio). Hasil disimpan di CDN (<code>hasil.url</code>). <code>{"url":"…","mode":"info"}</code> = cek info link, tidak memotong jatah.', `curl -X POST ${B}/v1/mochidown \\\n  -H "Authorization: Bearer ${K}" -H "Content-Type: application/json" \\\n  -d '{"url":"https://youtu.be/xxxx","tipe":"video","h":720}'\n\ncurl -H "Authorization: Bearer ${K}" ${B}/v1/mochidown/12345`)}
  ${blok('Real-ESRGAN (perbesar gambar)', 'Body: <code>url</code> gambar https (JPG / PNG / WebP; bisa unggah dulu ke cdn.zass.in), <code>model</code> = cepat | hd, <code>skala</code> = 2 | 4, <code>format</code> = png | jpg | webp, <code>w</code> &amp; <code>h</code> (opsional, ukuran gambar). Batas ukuran / piksel diperiksa ulang di server.', `curl -X POST ${B}/v1/esrgan \\\n  -H "Authorization: Bearer ${K}" -H "Content-Type: application/json" \\\n  -d '{"url":"https://cdn.zass.in/xxxx.jpg","model":"cepat","skala":2,"format":"png"}'\n\ncurl -H "Authorization: Bearer ${K}" ${B}/v1/esrgan/678`)}
  ${blok('MochiHD-Video (HD-kan video maks 60 detik)', 'Body: <code>url</code> video https (MP4 / MOV / WebM, unggah dulu ke cdn.zass.in), <code>engine</code> = cepat | ai (AI sangat lambat, otomatis pindah ke cepat kalau terlalu berat), <code>skala</code> = 2 | 4. Proses bisa 20+ menit; hasil di <code>hasil.url</code> (CDN Zass).', `curl -X POST ${B}/v1/hdvideo \\\n  -H "Authorization: Bearer ${K}" -H "Content-Type: application/json" \\\n  -d '{"url":"https://cdn.zass.in/xxxx.mp4","engine":"cepat","skala":2}'\n\ncurl -H "Authorization: Bearer ${K}" ${B}/v1/hdvideo/910`)}
  ${blok('Contoh Python', '', `import requests, time\nB = "${B}"\nH = {"Authorization": "Bearer ${K}"}\nr = requests.post(B + "/v1/esrgan", headers=H, json={"url": "https://cdn.zass.in/xxxx.jpg", "skala": 2}).json()\nid = r["id"]\nwhile True:\n    j = requests.get(f"{B}/v1/esrgan/{id}", headers=H).json()\n    print(j.get("status"), j.get("persen"), j.get("pesan"))\n    if j.get("selesai") or j.get("status") in ("gagal", "batal"): break\n    time.sleep(4)\nprint(j["hasil"]["url"] if j.get("hasil") else j)`)}
  <p class="hint">Kode galat umum: <code>401 key_salah</code>, <code>429 batas_api</code> (jatah API habis; <code>ulang_menit</code> = kapan pulih), <code>429 batas_harian</code> (jatah layanannya habis), <code>409 masih_ada_proses</code>, <code>503 bot_mati / antrean_penuh</code>. Status pekerjaan: <code>baru</code> → <code>jalan</code> → <code>selesai</code> | <code>gagal</code> | <code>batal</code>.</p>`;
  el.querySelectorAll('[data-apr-cp]').forEach(b => b.onclick = () => aprSalin(b.parentElement.previousElementSibling.textContent, b));
}

/* ---------- Owner ---------- */
function aprOwnInit() {
  const box = $('#aprOwn'); if (!box) return;
  box.innerHTML = '<details class="notice wa-card" id="aprOwnD"><summary><b>Pengaturan API (Owner)</b></summary><div id="aprOwnBody"><p class="hint">Memuat…</p></div></details>';
  $('#aprOwnD').addEventListener('toggle', async () => {
    if (!$('#aprOwnD').open) return; const b = $('#aprOwnBody');
    try {
      const r = await rpc('api_owner_info', {}); if (r.error) { b.innerHTML = '<p class="err">' + esc(APR_ERR[r.error] || r.error) + '</p>'; return; }
      b.innerHTML = `<p class="hint">Key aktif: ${r.kunci} · proses lewat API 24 jam terakhir: ${r.panggilan_24j}</p>
        <label class="fld"><span><input type="checkbox" id="aprOwAktif"> API dibuka</span></label>
        <label class="fld">Batas proses per key per 24 jam<input id="aprOwBatas" type="number" min="1" max="5000"></label>
        <div class="row wa-row"><button type="button" class="btn" id="aprOwSave">Simpan</button></div><p id="aprOwMsg" class="hint"></p>`;
      $('#aprOwAktif').checked = !!r.aktif; $('#aprOwBatas').value = r.batas;
      $('#aprOwSave').onclick = async () => { try { const x = await rpc('api_owner_cfg', { p_aktif: $('#aprOwAktif').checked, p_batas: +$('#aprOwBatas').value }); $('#aprOwMsg').textContent = x.error ? (APR_ERR[x.error] || x.error) : 'Disimpan.'; if (!x.error) aprLoad(APR.tok); } catch (e) { $('#aprOwMsg').textContent = aprNet(e); } };
    } catch (e) { b.innerHTML = '<p class="err">' + esc(aprNet(e)) + '</p>'; }
  });
}
