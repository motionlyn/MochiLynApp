/* FLERY (v237): ngobrol, disuruh, belajar, dan koding bareng AI bersifat TSUNDERE. Jawaban dibuat bot ml-bot di panel (model Qwen2.5 lokal, CPU), lewat ml-setup.sql.
   Memakai: app, esc, $, rpc, isOwner, tokenNow, chat, needLogin (app.js / saldo.js), kabar, konfirm (dialog.js). */
'use strict';

const MAI = { tok: 0, st: null, busy: false, jobId: 0, mode: 'chat', gaya: 'd', hist: [], own: null, ownBuilt: false, ownTok: 0, msgT: 0 };
const MAI_MODE = [['chat', 'Ngobrol'], ['suruh', 'Suruh'], ['pelajar', 'Pelajar'], ['kode', 'Kode'], ['ringkas', 'Ringkas'], ['terjemah', 'Terjemah']];
const MAI_HINT = { chat: 'Ngobrol santai dengan Flery…', suruh: 'Suruh Flery mengerjakan sesuatu (tulis caption, buat daftar, dll)…', pelajar: 'Mau belajar apa? Mis. "ajari aku array di JavaScript"…',
  kode: 'Minta kode atau tempel kode yang error…', ringkas: 'Tempel teks yang mau diringkas…', terjemah: 'Tempel teks yang mau diterjemahkan…' };
const MAI_ERR = {
  belum_masuk: 'Masuk dulu dengan akun Chat untuk memakai Flery.', ditutup: 'Flery sedang ditutup oleh Owner.', bot_mati: 'Server Flery sedang offline. Coba lagi nanti.',
  mode_tidak_valid: 'Mode tidak valid.', pesan_kosong: 'Tulis pesannya dulu.', pesan_terlalu_panjang: 'Pesan terlalu panjang (maks 3000 huruf).', masih_ada_proses: 'Flery masih menjawab pesan sebelumnya. Tunggu atau tekan Stop.',
  antrean_penuh: 'Antrean penuh, coba lagi sebentar.', bukan_owner: 'Hanya Owner. Login dulu lewat tombol Owner.', tidak_ada: 'Pekerjaan tidak ditemukan.',
  harian_tidak_valid: 'Jatah harian harus 0 - 2000 (0 = tanpa batas).', catatan_terlalu_panjang: 'Catatan "Ajari AI" maksimal 6000 huruf.'
};
const maiErr = r => r.error === 'batas_harian' ? `Jatah ${r.harian} pesan per 24 jam sudah habis. Coba lagi sekitar ${r.ulang_menit} menit lagi.`
  : r.error === 'diblokir' ? `Akunmu diblokir sementara. Sisa sekitar ${r.sisa} menit.` : (MAI_ERR[r.error] || ('Gagal: ' + r.error));
const maiNet = e => { const t = String((e && e.message) || e); return /ml_|PGRST202|Could not find the function|404/.test(t) ? 'Fungsi database belum ada. Jalankan ml-setup.sql di Supabase (SQL Editor).' : 'Koneksi bermasalah: ' + t.slice(0, 120); };
const maiWait = ms => new Promise(r => setTimeout(r, ms));
const maiAktif = () => location.hash === '#mochaai';
const maiLS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };

/* teks jawaban -> HTML aman: blok kode ```, `kode`, **tebal**, baris baru */
function maiFmt(t) {
  const parts = String(t || '').split(/```/); let out = '';
  parts.forEach((p, i) => {
    if (i % 2) { const nl = p.indexOf('\n'); const lang = nl > -1 && /^[\w+#.-]{0,20}$/.test(p.slice(0, nl).trim()) ? p.slice(0, nl).trim() : ''; const code = nl > -1 && lang !== '' || (nl === 0) ? p.slice(nl + 1) : p; out += `<div class="mai-code"><div class="mai-ch"><span>${esc(lang || 'kode')}</span><button type="button" class="mini mai-cp">Salin</button></div><pre><code>${esc(code.replace(/\n$/, ''))}</code></pre></div>`; }
    else out += esc(p).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  });
  return out;
}
function maiHist() { try { const h = JSON.parse(maiLS('mai:h') || '[]'); return Array.isArray(h) ? h.filter(x => x && (x.r === 'u' || x.r === 'a') && typeof x.t === 'string').slice(-40) : []; } catch (e) { return []; } }
function maiSave() { maiLS('mai:h', JSON.stringify(MAI.hist.slice(-40).map(x => ({ r: x.r, t: x.t.slice(0, 3000) })))); }
function maiMsg(t, bad) { const el = $('#maiMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; }
function maiBubble(r, t, id) { const log = $('#maiLog'); if (!log) return null; const d = document.createElement('div'); d.className = 'mai-b ' + (r === 'u' ? 'mai-u' : 'mai-a'); if (id) d.id = id; d.innerHTML = r === 'u' ? esc(t).replace(/\n/g, '<br>') : maiFmt(t); log.appendChild(d); maiScroll(); return d; }
function maiScroll() { const log = $('#maiLog'); if (log) log.scrollTop = log.scrollHeight; }
function maiClicks() { const log = $('#maiLog'); if (!log || log.dataset.cp) return; log.dataset.cp = '1'; log.addEventListener('click', async e => { const b = e.target.closest && e.target.closest('.mai-cp'); if (!b) return; const code = b.closest('.mai-code').querySelector('code').textContent; try { await navigator.clipboard.writeText(code); b.textContent = 'Tersalin ✓'; setTimeout(() => { b.textContent = 'Salin'; }, 1800); } catch (x) { prompt('Salin kode:', code); } }); }

function viewMochaAi() {
  document.title = 'Flery – MochiLyn';
  MAI.tok++; MAI.st = null; MAI.busy = false; MAI.jobId = 0; MAI.own = null; MAI.ownBuilt = false;
  const m = maiLS('mai:mode'); MAI.mode = MAI_MODE.some(x => x[0] === m) ? m : 'chat'; MAI.hist = maiHist(); MAI.gaya = maiLS('mai:gaya') === 'p' ? 'p' : 'd';
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Flery</h1>
  <p class="hint">Ngobrol, nyuruh, belajar, dan koding bareng Flery, AI yang gengsian tapi diam-diam peduli 😤. Jalan di server MochiLyn (bukan di HP kamu), jadi balasannya bisa makan beberapa detik sampai menit. Perlu masuk akun Chat. Di WhatsApp: <code>.ml</code>, di Telegram: <code>/ml</code>, di Chat Global: tag <code>@flery</code>.</p>
  <section class="notice up-box">
    <div id="maiSt" class="wa-badge"><i></i><span>Memeriksa server…</span></div><p class="hint" id="maiStInfo"></p>
    <div class="up-grp"><b>Mode</b><div class="up-seg" id="maiModes">${MAI_MODE.map(([v, t]) => `<button type="button" class="mini${v === MAI.mode ? ' on' : ''}" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="up-grp"><b>Gaya</b><div class="up-seg" id="maiGaya"><button type="button" class="mini${MAI.gaya === 'd' ? ' on' : ''}" data-v="d">Default (tsundere)</button><button type="button" class="mini${MAI.gaya === 'p' ? ' on' : ''}" data-v="p">Cewek biasa</button></div></div>
    <div id="maiLog" class="mai-log" aria-live="polite"></div>
    <label class="fld"><span class="sr-only">Pesan</span><textarea id="maiIn" rows="3" maxlength="3000" placeholder=""></textarea></label>
    <div class="up-row"><button type="button" class="btn" id="maiGo">▶ Kirim</button><button type="button" class="mini" id="maiStop" hidden>■ Stop</button><button type="button" class="mini" id="maiClr">Hapus obrolan</button></div>
    <p id="maiMsg" class="hint" aria-live="polite"></p>
  </section>
  <div id="maiOwn"></div>`;
  const mi = $('#maiIn'); mi.placeholder = MAI_HINT[MAI.mode];
  document.querySelectorAll('#maiModes button').forEach(b => b.onclick = () => { MAI.mode = b.dataset.v; maiLS('mai:mode', MAI.mode); mi.placeholder = MAI_HINT[MAI.mode]; document.querySelectorAll('#maiModes button').forEach(x => x.classList.toggle('on', x === b)); });
  document.querySelectorAll('#maiGaya button').forEach(b => b.onclick = () => { MAI.gaya = b.dataset.v; maiLS('mai:gaya', MAI.gaya); document.querySelectorAll('#maiGaya button').forEach(x => x.classList.toggle('on', x === b)); });
  mi.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey)) { e.preventDefault(); maiKirim(); } });
  $('#maiGo').onclick = () => maiKirim(); $('#maiStop').onclick = () => maiBatal();
  $('#maiClr').onclick = async () => { if (MAI.busy) return; if (MAI.hist.length && !(await konfirm('Hapus semua obrolan dengan Flery di browser ini?', { ya: 'Hapus' }))) return; MAI.hist = []; maiSave(); $('#maiLog').innerHTML = ''; maiSapa(); };
  maiClicks();
  if (!MAI.hist.length) maiSapa(); else MAI.hist.forEach(x => maiBubble(x.r, x.t));
  if (isOwner()) maiOwnInit();
  maiStLoop(MAI.tok);
}
function maiSapa() { const d = maiBubble('a', 'Hmph, akhirnya datang juga. Jangan salah paham, aku bukan nungguin kamu ya! Mau ngobrol, nyuruh, belajar, atau koding? Cepat bilang, baka. 😤'); if (d) d.classList.add('mai-hi'); }

async function maiStLoop(my) {
  if (my !== MAI.tok || !maiAktif()) return;
  try { MAI.st = await rpc('ml_status', { p_token: tokenNow() }); if (my === MAI.tok) maiPaintSt(); }
  catch (e) { const el = $('#maiSt'); if (el && my === MAI.tok) { el.className = 'wa-badge'; el.innerHTML = '<i></i><span>' + esc(maiNet(e)) + '</span>'; } }
  setTimeout(() => maiStLoop(my), document.hidden ? 30000 : 12000);
}
function maiPaintSt() {
  const s = MAI.st, el = $('#maiSt'); if (!s || !el) return;
  let cls = '', t;
  if (!s.aktif && !s.owner) t = 'Flery sedang ditutup oleh Owner.';
  else if (!s.bot_online) t = 'Server Flery offline. Coba lagi nanti.';
  else if (!(s.model || []).length) { cls = 'wa-wait'; t = 'Server online, model AI masih diunduh (pertama kali bisa beberapa menit).'; }
  else { cls = 'wa-ok'; t = 'Flery siap (server online)'; }
  el.className = 'wa-badge ' + cls; el.innerHTML = '<i></i><span>' + esc(t) + '</span>';
  const bits = []; if (s.bot_online) { if (s.antrean) bits.push('antrean: ' + s.antrean); if (!s.owner && s.harian > 0) bits.push(`jatahmu: ${s.terpakai}/${s.harian} pesan per 24 jam`); }
  const inf = $('#maiStInfo'); if (inf) inf.textContent = bits.join(' · ');
}
function maiBusy(b) { MAI.busy = b; const go = $('#maiGo'), st = $('#maiStop'); if (go) go.disabled = b; if (st) st.hidden = !b; const mi = $('#maiIn'); if (mi) mi.disabled = b; }

async function maiKirim() {
  if (MAI.busy) return;
  if (!isOwner() && !chat) return needLogin('Masuk atau daftar dulu untuk memakai Flery.');
  const mi = $('#maiIn'), teks = (mi.value || '').trim(); if (!teks) return maiMsg('Tulis pesannya dulu.', true);
  const my = MAI.tok, riwayat = MAI.hist.slice(-8).map(x => ({ r: x.r, t: x.t.slice(0, 1500) }));
  maiMsg(''); maiBusy(true);
  let kini = null, bub = null;
  try {
    const r = await rpc('ml_kirim', { p_token: tokenNow(), p_mode: MAI.mode, p_pesan: teks, p_riwayat: riwayat, p_gaya: MAI.gaya });
    if (r.error) { maiMsg('❌ ' + maiErr(r), true); maiBusy(false); return; }
    mi.value = ''; MAI.jobId = r.id; MAI.hist.push({ r: 'u', t: teks }); maiSave(); maiBubble('u', teks);
    bub = maiBubble('a', '…'); if (bub) bub.classList.add('mai-wait');
    for (;;) {
      await maiWait(1500); if (my !== MAI.tok) return;
      let j; try { j = await rpc('ml_cek', { p_token: tokenNow(), p_id: r.id }); } catch (e) { maiMsg(maiNet(e), true); continue; }
      if (my !== MAI.tok) return;
      if (j.error) { if (bub) bub.innerHTML = esc('❌ ' + maiErr(j)); break; }
      if (j.status === 'baru') { maiMsg(`Mengantre… urutan ke-${j.posisi || 1}`); if (bub && !kini) bub.textContent = 'Mengantre…'; }
      else if (j.status === 'jalan') { maiMsg(j.info || 'Flery lagi mikir…'); if (j.teks && bub) { kini = j.teks; bub.classList.remove('mai-wait'); bub.innerHTML = maiFmt(kini); maiScroll(); } else if (bub && !kini) bub.textContent = 'Flery lagi mikir…'; }
      else if (j.status === 'selesai') { kini = j.teks || kini || ''; if (bub) { bub.classList.remove('mai-wait'); bub.innerHTML = maiFmt(kini); } MAI.hist.push({ r: 'a', t: kini }); maiSave(); maiMsg(j.info || ''); maiScroll(); break; }
      else if (j.status === 'batal') { if (bub) { bub.classList.remove('mai-wait'); bub.innerHTML = kini ? maiFmt(kini) + '<br><i>(dihentikan)</i>' : '<i>(dibatalkan)</i>'; } if (kini) { MAI.hist.push({ r: 'a', t: kini }); maiSave(); } maiMsg(''); break; }
      else { if (bub) { bub.classList.remove('mai-wait'); bub.innerHTML = esc('❌ ' + (j.info || 'Gagal membuat jawaban.')); } maiMsg(''); MAI.hist.pop(); maiSave(); break; }
    }
  } catch (e) { maiMsg(maiNet(e), true); if (bub) bub.remove(); }
  if (my === MAI.tok) maiBusy(false);
}
async function maiBatal() { if (!MAI.jobId) return; try { await rpc('ml_batal', { p_token: tokenNow(), p_id: MAI.jobId }); maiMsg('Menghentikan…'); } catch (e) { maiMsg(maiNet(e), true); } }

/* ---------- panel Owner ---------- */
function maiOwnMsg(t, bad) { const el = $('#maiOwnMsg'); if (!el) return; el.textContent = t || ''; el.className = bad ? 'err' : 'hint'; clearTimeout(MAI.msgT); if (t) MAI.msgT = setTimeout(() => { const e = $('#maiOwnMsg'); if (e) e.textContent = ''; }, 8000); }
function maiOwnInit() {
  const box = $('#maiOwn'); if (!box) return;
  box.innerHTML = '<details class="notice wa-card" id="maiOwnD"><summary><b>Pengaturan Flery (Owner)</b></summary><div id="maiOwnBody"><p class="hint">Memuat…</p></div></details>';
  $('#maiOwnD').addEventListener('toggle', () => { if ($('#maiOwnD').open) { MAI.ownTok++; maiOwnLoop(MAI.ownTok, MAI.tok); } else MAI.ownTok++; });
}
async function maiOwnLoop(my, page) {
  const d = $('#maiOwnD'); if (my !== MAI.ownTok || page !== MAI.tok || !maiAktif() || !d || !d.open || !isOwner()) return;
  await maiOwnPoll(page); setTimeout(() => maiOwnLoop(my, page), document.hidden ? 10000 : 4000);
}
async function maiOwnPoll(page) {
  try {
    const r = await rpc('ml_owner_info', {}); if (page !== MAI.tok) return;
    if (r && r.error) { const b = $('#maiOwnBody'); if (b && !MAI.ownBuilt) b.innerHTML = '<p class="err">' + esc(MAI_ERR[r.error] || r.error) + '</p>'; return; }
    MAI.own = r; if (!MAI.ownBuilt) maiOwnBuild(); maiOwnPaint();
  } catch (e) { if (!MAI.ownBuilt) { const b = $('#maiOwnBody'); if (b) b.innerHTML = '<p class="err">' + esc(maiNet(e)) + '</p>'; } else maiOwnMsg('Koneksi terputus, mencoba lagi…', true); }
}
function maiOwnBuild() {
  MAI.ownBuilt = true; const c = MAI.own.cfg;
  $('#maiOwnBody').innerHTML = `
  <div id="maiOwnSt"></div><p id="maiOwnMsg" class="hint" aria-live="polite"></p>
  <h3 class="md-h3">Sambungkan server</h3>
  <p class="hint">1) Jalankan <code>ml-setup.sql</code> di Supabase. 2) Upload folder <code>ml-bot</code> ke panel dan pasang <code>start-semua.js</code> terbaru (jalan otomatis, log berawalan <code>[ML]</code>). 3) Buat <code>ml-bot/.env</code> dari <code>.env.example</code>: <code>ML_BOT_TOKEN</code> diisi SAMA dengan <code>WA_BOT_TOKEN</code> di .env kuroko-bot (tidak perlu token baru). Pertama kali jalan, model AI (±1 GB) diunduh otomatis.</p>
  <h3 class="md-h3">Batas</h3>
  <label class="fld"><span><input type="checkbox" id="maiOwAktif"> Menu terbuka untuk pengguna biasa</span></label>
  <label class="fld">Jatah pesan per akun per 24 jam (0 = tanpa batas; Owner &amp; bot WA tanpa jatah)<input type="number" id="maiOwHarian" min="0" max="2000" value="${esc(String(c.harian))}"></label>
  <label class="fld">Gaya Flery saat di-tag <code>@flery</code> di Chat Global<select id="maiOwGayaChat"><option value="d">Default (tsundere)</option><option value="p">Cewek biasa (santai)</option></select></label>
  <h3 class="md-h3">Ajari AI</h3>
  <p class="hint">Tulis apa saja yang harus diketahui Flery: info tentang MochiLyn, aturan menjawab, potongan kode / cara kerjamu. Isi ini dibaca AI di setiap jawaban (maks 6000 huruf; makin panjang makin lambat). Dari WhatsApp (Creator): <code>.ml ajari &lt;catatan&gt;</code>.</p>
  <label class="fld"><textarea id="maiOwCat" rows="8" maxlength="6000" placeholder="Contoh: Pemilikmu bernama MochiLyn. Website ini punya menu Real-ESRGAN, MochiDown, dll. Kalau ditanya cara membuat plugin, jelaskan langkah demi langkah…"></textarea></label>
  <div class="row wa-row"><button type="button" class="mini" id="maiOwSimpan">Simpan pengaturan</button><button type="button" class="mini" id="maiOwLog">Hapus log</button></div>
  <h3 class="md-h3">Antrean terakhir</h3><div id="maiOwAntri" class="hint"></div>
  <h3 class="md-h3">Log bot</h3><pre id="maiOwLogBox" class="md-log"></pre>`;
  $('#maiOwAktif').checked = !!c.aktif; $('#maiOwGayaChat').value = c.gaya_chat === 'p' ? 'p' : 'd'; $('#maiOwCat').value = c.catatan || '';
  $('#maiOwSimpan').onclick = async () => {
    try { const r = await rpc('ml_owner_cfg', { p_aktif: $('#maiOwAktif').checked, p_harian: +$('#maiOwHarian').value, p_catatan: $('#maiOwCat').value }); if (r.error) return maiOwnMsg('❌ ' + (MAI_ERR[r.error] || r.error), true); try { await rpc('ml_owner_gaya_chat', { p_gaya: $('#maiOwGayaChat').value }); } catch (e) { /* SQL v241 belum dijalankan */ } maiOwnMsg('Tersimpan ✓'); }
    catch (e) { maiOwnMsg(maiNet(e), true); }
  };
  $('#maiOwLog').onclick = async () => { try { await rpc('ml_owner_log_hapus', {}); maiOwnMsg('Log dihapus.'); } catch (e) { maiOwnMsg(maiNet(e), true); } };
}
function maiOwnPaint() {
  const o = MAI.own; if (!o) return;
  const on = o.hb_umur !== null && o.hb_umur < 45, sp = o.spek || {};
  const st = $('#maiOwnSt'); if (st) st.innerHTML = `<div class="wa-badge ${on ? 'wa-ok' : ''}"><i></i><span>${on ? 'Bot online' : 'Bot offline'}</span></div><p class="hint">${esc([o.versi, 'Model siap: ' + ((o.model || []).join(', ') || 'belum ada'), sp.model_aktif ? 'di RAM: ' + sp.model_aktif : '', sp.cpu_inti ? sp.cpu_inti + ' inti' : '', sp.ram_bebas_mb ? 'RAM bebas ' + sp.ram_bebas_mb + ' MB' : '', `berhasil ${o.ok} · gagal ${o.gagal}`].filter(Boolean).join(' · '))}</p>`;
  const an = $('#maiOwAntri'); if (an) an.innerHTML = (o.antri || []).map(a => `#${a.id} · ${esc(a.akun)} · ${esc(a.mode)} · <b>${esc(a.status)}</b> · ${esc(a.pesan || '')}${a.info ? ' · ' + esc(a.info) : ''}`).join('<br>') || 'Belum ada.';
  const lg = $('#maiOwLogBox'); if (lg) { const at = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 20; lg.textContent = (o.log || []).map(x => `${x.waktu ? new Date(x.waktu).toLocaleTimeString('id-ID', { hour12: false }) : ''} [${x.l}] ${x.t}`).join('\n') || '(kosong)'; if (at) lg.scrollTop = lg.scrollHeight; }
}
