/* SALDO MOCHI (v17). Butuh saldo-setup.sql. Memakai fungsi dari app.js: rpc, chat, saveChat, openChat, dlg, closeDlg, showOrder, payView, dll. */
'use strict';

const SALDO = { saldo: null, hide: false };
const fmtK = n => (Number(n) / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 });
const saldoTxt = n => `${fmtK(n)}k`;      // 5000 -> "5k", 4500 -> "4,5k", 0 -> "0k"
const qrisFee = total => Math.ceil(total * 0.005);                // fee QRIS 0,5% (sama dengan saldo-setup.sql)
const TRX_ST = { menunggu: 'Menunggu bayar', lunas: 'Lunas', sukses: 'Berhasil', kadaluarsa: 'Kedaluwarsa', batal: 'Dibatalkan', gagal: 'Gagal', perlu_refund: 'Perlu refund' };
const TOP_NOTE = 'Top-up tidak bisa di-refund. Ada error atau saldo tidak masuk? Chat admin lewat tombol ✉ di atas (atau tombol Chat admin) dan kirim ID transaksi (TU-…).';

Object.assign(PERR, {
  sesi_habis: 'Sesi habis. Masuk lagi di Chat.', saldo_kurang: 'Saldo Mochi tidak cukup.',
  nominal_tidak_valid: 'Nominal tidak valid (minimal 1k, maksimal 1.000k).'
});

/* ---------- bar saldo di atas ---------- */
function saldoRender() {
  const bar = $('#saldoBar'); if (!bar) return;
  bar.hidden = !useDb || SALDO.hide;
  const v = $('#saldoVal');
  if (v) v.textContent = chat ? (SALDO.saldo === null ? '…' : saldoTxt(SALDO.saldo)) : (isOwner() ? 'Mode Owner' : 'masuk dulu');
  const ub = $('#userBtn'); if (ub) ub.hidden = !isOwner();
}
function saldoRoute(h) { SALDO.hide = /^#(games|tools|voice)(\/|$)/.test(h || ''); saldoRender(); }
async function saldoRefresh() {
  if (!useDb) return;
  if (!chat) { SALDO.saldo = null; return saldoRender(); }
  try {
    const r = await rpc('saldo_saya', { p_token: chat.token });
    if (r && r.error === 'sesi_habis') { saveChat(null); SALDO.saldo = null; }
    else if (r && typeof r.saldo === 'number') { SALDO.saldo = r.saldo; SALDO.kh = r.kirim_hari; SALDO.kb = r.kirim_batas; SALDO.km = r.kirim_min; }
  } catch (e) { /* offline / saldo-setup.sql belum dijalankan: biarkan tampilan lama */ }
  saldoRender();
}
async function needLogin(msg) {
  if (isOwner() && !chat) { kabar('Keluar dari Mode Owner dulu, lalu masuk / daftar dengan akun Chat untuk memakai Saldo Mochi.'); return; }
  if (typeof loginGo === 'function') { document.querySelectorAll('dialog[open]').forEach(d => d.close()); return loginGo(msg || 'Masuk atau daftar dulu untuk memakai Saldo Mochi.'); }
  await openChat();
  const h = $('#chatAuthHint'); if (h && !chat) h.textContent = msg || 'Masuk atau daftar dulu untuk memakai Saldo Mochi.';
}

/* ---------- pilih cara bayar (dipanggil dari startBuy di app.js) ---------- */
async function saldoPilihBayar(pr, k, qty) {
  if (!chat) return needLogin('Masuk atau daftar dulu untuk membeli. Pembelian dan riwayatnya tersimpan di akunmu.');
  await saldoRefresh();
  if (!chat) return needLogin('Sesi habis. Masuk lagi untuk membeli.');
  const total = k.harga * qty, fee = qrisFee(total), saldo = SALDO.saldo || 0, cukup = saldo >= total;
  const d = dlg('mtdDlg', `<h2>Pilih pembayaran</h2><p class="pay-sum">${esc(pr.nama)} · ${esc(k.label)} × ${qty}</p>
    <div class="mtd">
      <button type="button" class="mtd-btn" data-m="saldo" ${cukup ? '' : 'disabled'}><b>Saldo Mochi</b><span>${rupiah(total)} · tanpa fee</span><small>Saldomu: ${esc(saldoTxt(saldo))}${cukup ? '' : ' · kurang ' + rupiah(total - saldo)}</small></button>
      <button type="button" class="mtd-btn" data-m="qris"><b>QRIS</b><span>${rupiah(total + fee)}</span><small>Termasuk fee 0,5% (${rupiah(fee)})</small></button>
    </div>
    ${cukup ? '' : '<div class="row"><button type="button" class="mini" data-m="topup">+ Top-up saldo</button></div>'}
    <div class="row"><button type="button" class="btn ghost" id="mtdX">Batal</button></div>`, 'pay');
  $('#mtdX').onclick = () => d.close();
  d.onclick = e => {
    const b = e.target.closest('button[data-m]'); if (!b || b.disabled) return;
    d.close();
    ({ saldo: () => saldoBeli(pr, k, qty), qris: () => startBuyQris(pr, k, qty), topup: () => saldoTopup() })[b.dataset.m]();
  };
}
async function saldoBeli(pr, k, qty) {
  stopPay(); const tok = payTok;
  payView('<h2>Memproses…</h2><p class="note">Mohon tunggu sebentar.</p>');
  try {
    const o = await rpc('premium_beli_saldo', { p_token: chat.token, p_paket: k.id, p_qty: qty });
    if (tok !== payTok) return;
    if (o.error === 'sesi_habis') { saveChat(null); SALDO.saldo = null; saldoRender(); closeDlg('payDlg'); return needLogin('Sesi habis. Masuk lagi untuk membeli.'); }
    if (o.error === 'saldo_kurang') {
      SALDO.saldo = o.saldo; saldoRender();
      payView(`<h2>Saldo tidak cukup</h2><p class="err">Butuh ${rupiah(o.butuh)}, saldomu ${rupiah(o.saldo)}.</p><div class="row"><button type="button" class="btn ghost" id="pclose">Tutup</button><button type="button" class="btn" id="ptop">+ Top-up</button></div>`);
      bindClose(); $('#ptop').onclick = () => { closeDlg('payDlg'); saldoTopup(); }; return;
    }
    if (o.error) {
      payView(`<h2>Belum bisa dibeli</h2><p class="err">${esc((PERR[o.error] || 'Gagal. Coba lagi.') + (o.error === 'stok_kurang' ? ` Sisa ${o.stok}.` : ''))}</p>${payClose}`);
      bindClose(); reloadPrem(); return;
    }
    SALDO.saldo = o.saldo; saldoRender();
    showOrder(o); reloadPrem();
  } catch (e) {
    if (tok === payTok) { payView(`<h2>Gagal memproses</h2><p class="err">Coba lagi sebentar. Saldo tidak berkurang kalau pesan tidak muncul; cek riwayat Saldo Mochi.</p><p class="hint">Info teknis: ${esc(String(e && e.message || e).slice(0, 240))}</p>${payClose}`); bindClose(); }
  }
}

/* ---------- top-up (QRIS) ---------- */
let topTimer = 0, topTick = 0, topTok = 0;
function topStop() { clearTimeout(topTimer); clearInterval(topTick); topTimer = topTick = 0; topTok++; }
function topView(html) { const d = dlg('topDlg', html, 'pay'); d.onDlgClose = topStop; return d; }
const topClose = '<div class="row"><button type="button" class="btn ghost" id="tclose">Tutup</button></div>';
const topBind = () => { const b = $('#tclose'); if (b) b.onclick = () => closeDlg('topDlg'); };
const trxBox = kode => `<p class="hint">ID transaksi:</p><p class="kodebox">${esc(kode)}</p>`;

function saldoTopup() {
  if (!useDb) return;
  const owner = isOwner();
  if (!chat && !owner) return needLogin('Masuk atau daftar dulu untuk top-up Saldo Mochi.');
  topStop();
  const d = topView(`<form id="topForm"><h2>Top-up Saldo Mochi</h2>
    <p class="hint">Saldo Mochi = rupiah (1k = Rp1.000), dipakai untuk membeli barang. Dibayar lewat QRIS, saldo masuk otomatis.</p>
    <div class="preset">${[5000, 10000, 20000, 50000, 100000].map(n => `<button type="button" class="mini" data-n="${n}">${fmtK(n)}k</button>`).join('')}</div>
    <label class="fld">Nominal<input id="tn" inputmode="decimal" autocomplete="off" placeholder="mis. 5k atau 5000" required></label>
    <p class="qty-total" id="tpv">&nbsp;</p>
    <p class="warn">⚠️ ${esc(TOP_NOTE)}</p>
    ${owner ? `<div class="owner-free"><b>Khusus Owner</b><label class="fld">Tambah saldo ke akun (username atau ID)<input id="tu" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(chat ? chat.username : '')}" placeholder="username"></label>\n      <button type="button" class="btn" id="tfree">Tambah gratis (tanpa bayar)</button></div>` : ''}
    <p class="err" id="te" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="tcan">Batal</button>${chat ? '<button class="btn" id="tgo">Bayar</button>' : ''}</div></form>`);
  const nom = () => toRupiah($('#tn').value);
  const upd = () => { const n = nom(); $('#tpv').innerHTML = n !== null && n >= 1000 && n <= 1000000 ? `Saldo masuk: <b>${esc(saldoTxt(n))}</b>` : '&nbsp;'; };
  $('#tcan').onclick = () => d.close();
  $('#tn').oninput = upd;
  d.querySelector('.preset').onclick = e => { const b = e.target.closest('button[data-n]'); if (!b) return; $('#tn').value = b.dataset.n; upd(); };
  if (owner) $('#tfree').onclick = async () => {
    const n = nom(), u = await idUser($('#tu').value);
    if (n === null || n < 1 || n > 10000000) { $('#te').textContent = 'Isi nominal yang benar (maksimal 10.000k).'; return; }
    if (!u) { $('#te').textContent = 'Isi username atau ID akun tujuan.'; return; }
    if (!(await konfirm(`Tambah saldo @${u} sebesar ${saldoTxt(n)} tanpa pembayaran?`))) return;
    $('#te').textContent = ''; $('#tfree').disabled = true;
    try {
      const r = await rpc('saldo_owner_sesuaikan', { p_username: u, p_nominal: n, p_catatan: 'Top-up gratis (owner)' });
      if (r.error) { $('#te').textContent = r.error === 'akun_tidak_ada' ? 'Akun dengan username itu tidak ditemukan.' : r.error === 'bukan_owner' ? 'Login owner lagi.' : 'Gagal: ' + r.error; $('#tfree').disabled = false; return; }
      if (chat && chat.username.toLowerCase() === u.toLowerCase()) { SALDO.saldo = r.saldo; saldoRender(); }
      topView(`<h2>Saldo ditambah ✅</h2><p class="pay-sum">@${esc(u)} +<b>${esc(saldoTxt(n))}</b> (gratis, owner)</p><p class="pay-sum">Saldo sekarang: <b>${esc(saldoTxt(r.saldo))}</b></p>${trxBox(r.kode)}${topClose}`);
      topBind();
    } catch (x) { $('#te').textContent = 'Gagal menambah saldo. Login owner lagi.'; $('#tfree').disabled = false; }
  };
  $('#topForm').onsubmit = async e => {
    e.preventDefault();
    if (!chat) return;
    const n = nom();
    if (n === null || n < 1000 || n > 1000000) { $('#te').textContent = PERR.nominal_tidak_valid; return; }
    $('#te').textContent = ''; $('#tgo').disabled = true;
    topStop(); const tok = topTok;
    topView('<h2>Membuat QRIS…</h2><p class="note">Mohon tunggu sebentar.</p>');
    try {
      const o = await rpc('saldo_topup_buat', { p_token: chat.token, p_nominal: n });
      if (tok !== topTok) return;
      if (o.error === 'sesi_habis') { saveChat(null); SALDO.saldo = null; saldoRender(); closeDlg('topDlg'); return needLogin('Sesi habis. Masuk lagi untuk top-up.'); }
      if (o.error) {
        topView(`<h2>Belum bisa dibuat</h2><p class="err">${esc(PERR[o.error] || 'Gagal. Coba lagi.')}</p>${o.detail ? `<p class="hint">Info teknis: ${esc(o.detail)}</p>` : ''}${o.kode ? trxBox(o.kode) : ''}<p class="hint">${esc(TOP_NOTE)}</p>${topClose}`);
        return topBind();
      }
      topShow(o);
    } catch (x) {
      if (tok === topTok) { topView(`<h2>Gagal membuat top-up</h2><p class="err">Coba lagi sebentar.</p><p class="hint">Info teknis: ${esc(String(x && x.message || x).slice(0, 240))}</p>${topClose}`); topBind(); }
    }
  };
}
function topShow(o) {
  topStop(); const tok = topTok;
  if (typeof o.saldo === 'number') { SALDO.saldo = o.saldo; saldoRender(); }
  if (o.status === 'sukses') {
    saldoRefresh();
    topView(`<h2>Top-up berhasil ✅</h2><p class="pay-sum">Saldo masuk: <b>${esc(saldoTxt(o.nominal))}</b></p>
      <p class="pay-sum">Saldo sekarang: <b>${esc(saldoTxt(o.saldo_setelah !== null && o.saldo_setelah !== undefined ? o.saldo_setelah : (SALDO.saldo || 0)))}</b></p>${trxBox(o.kode)}${topClose}`);
    return topBind();
  }
  if (o.status !== 'menunggu') {
    topView(`<h2>Top-up ${o.status === 'batal' ? 'dibatalkan' : o.status === 'gagal' ? 'gagal' : 'kedaluwarsa'}</h2>
      <p>Sudah terlanjur bayar? Tekan “Cek pembayaran”. Kalau belum, buat top-up baru.</p>${trxBox(o.kode)}<p class="hint">${esc(TOP_NOTE)}</p>
      <div class="row"><button type="button" class="btn ghost" id="tclose">Tutup</button><button type="button" class="btn ghost" id="tdm">Chat admin</button><button type="button" class="btn" id="tcheck">Cek pembayaran</button></div>`);
    topBind(); $('#tcheck').onclick = () => saldoCekTopup(o.kode);
    $('#tdm').onclick = () => { closeDlg('topDlg'); dmAdmin(`Halo admin, ada masalah dengan top-up saya.\nID transaksi: ${o.kode}\nMasalahnya: `); }; return;
  }
  topView(`<h2>Top-up lewat QRIS</h2>${qrisCard(o, 'Saldo Mochi', `Saldo masuk: <b>${esc(saldoTxt(o.nominal))}</b>`)}
    ${trxBox(o.kode)}
    <p class="hint">Scan dengan e-wallet atau m-banking. Saldo masuk otomatis, jangan tutup halaman ini. ${esc(TOP_NOTE)}</p>
    <div class="row"><button type="button" class="btn ghost" id="tb">Batalkan</button><button type="button" class="btn" id="tc">Cek pembayaran</button></div>`);
  const status = t => { const e = $('#ps'); if (e) e.textContent = t; };
  const deadline = Date.now() + o.sisa * 1000, total0 = o.sisa;
  const poll = async () => {
    clearTimeout(topTimer);
    if (tok !== topTok) return;
    try {
      const r = await rpc('saldo_topup_cek', { p_token: chat.token, p_kode: o.kode });
      if (tok !== topTok) return;
      if (r.error) throw new Error();
      if (r.status !== 'menunggu') return topShow(r);
      status('Menunggu pembayaran…');
    } catch (e) { status('Koneksi bermasalah, mencoba lagi…'); }
    if (tok === topTok) topTimer = setTimeout(poll, 4000);
  };
  const tick = async () => {
    const s = Math.max(0, Math.round((deadline - Date.now()) / 1000)), cd = $('#cd');
    if (cd) cd.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    qrisBar(s, total0);
    if (s > 0) return;
    clearInterval(topTick); clearTimeout(topTimer); topTick = 0;
    try { const r = await rpc('saldo_topup_cek', { p_token: chat.token, p_kode: o.kode }); if (tok !== topTok) return; topShow(r.status === 'menunggu' ? Object.assign(r, { status: 'kadaluarsa' }) : r); }
    catch (e) { if (tok === topTok) topShow(Object.assign({}, o, { status: 'kadaluarsa' })); }
  };
  topTick = setInterval(tick, 1000); tick();
  topTimer = setTimeout(poll, 3000);
  $('#tc').onclick = () => { status('Memeriksa…'); poll(); };
  $('#tb').onclick = async () => {
    if (!(await konfirm('Batalkan top-up ini?'))) return;
    try { const r = await rpc('saldo_topup_batal', { p_token: chat.token, p_kode: o.kode }); topShow(r); } catch (e) { status('Gagal membatalkan. Coba lagi.'); }
  };
}
async function saldoCekTopup(kode) {
  if (!chat) return needLogin();
  topStop(); const tok = topTok;
  topView('<h2>Memeriksa top-up…</h2><p class="note">Mohon tunggu.</p>');
  try {
    const r = await rpc('saldo_topup_cek', { p_token: chat.token, p_kode: kode });
    if (tok !== topTok) return;
    if (r.error) throw new Error();
    topShow(r);
  } catch (e) { if (tok === topTok) { topView(`<h2>Gagal memeriksa</h2><p class="err">Coba lagi sebentar.</p>${topClose}`); topBind(); } }
}

/* ---------- kirim Saldo Mochi ke user lain (min 2,5k; maks 50k per hari; Owner tanpa batas) ---------- */
const kFee = n => Math.ceil((n * 4) / 1000);   // fee transfer 0,4% (dibulatkan ke atas), ditanggung pengirim
const kErr = r => ({
  sesi_habis: 'Sesi habis. Masuk lagi.', user_tidak_ada: 'Username tidak ditemukan.', tidak_bisa_diri_sendiri: 'Tidak bisa kirim ke diri sendiri.',
  nominal_kurang: `Minimal kirim ${saldoTxt(r.min || 2500)}.`, nominal_tidak_valid: 'Nominal tidak valid.',
  batas_harian: `Batas kirim ${saldoTxt(50000)} per hari. Sisa hari ini: ${saldoTxt(r.sisa || 0)}.`,
  saldo_kurang: `Saldo Mochi tidak cukup. Butuh nominal + fee 0,4%${r.butuh ? ' (' + saldoTxt(r.butuh) + ')' : ''}.`, terlalu_sering: 'Terlalu sering mengirim (maks 10 kali per jam). Coba lagi nanti.',
  diblokir: 'Akun sedang diblokir, tidak bisa mengirim.'
}[r.error] || 'Gagal. Pastikan saldo-kirim-setup.sql sudah dijalankan.');
async function saldoKirim(user) {
  if (!useDb) return;
  const owner = isOwner();
  if (!chat && !owner) return needLogin('Masuk atau daftar dulu untuk mengirim Saldo Mochi.');
  if (chat && !owner) await saldoRefresh();
  const KB = SALDO.kb || 50000, KM = SALDO.km || 2500, kh = SALDO.kh || 0;
  const d = dlg('kirimDlg', `<form id="kForm"><h2>Kirim Saldo Mochi</h2>
    <p class="hint">${owner ? 'Mode Owner: tanpa batas, tidak memotong saldo siapa pun.' : `Minimal ${esc(saldoTxt(KM))} per kirim, maksimal ${esc(saldoTxt(KB))} per hari. Terkirim hari ini: ${esc(saldoTxt(kh))} (sisa ${esc(saldoTxt(Math.max(0, KB - kh)))}). Fee 0,4% ditanggung pengirim, tidak bisa dibatalkan.`}</p>
    ${owner ? '' : `<p class="saldo-big">Saldomu: ${esc(saldoTxt(SALDO.saldo || 0))}</p>`}
    <label class="fld">Username atau ID penerima<input id="ku" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="30" value="${esc(user || '')}" required></label>
    <label class="fld">Nominal<input id="kn" inputmode="decimal" autocomplete="off" placeholder="mis. 5k atau 5000" required></label>
    <label class="fld">Pesan (opsional)<input id="kc" maxlength="60" autocomplete="off"></label>
    <p class="qty-total" id="kpv">&nbsp;</p><p class="err" id="ke" role="alert"></p>
    <div class="row"><button type="button" class="btn ghost" id="kx">Batal</button><button class="btn" id="kgo">Kirim</button></div></form>`, 'pay');
  $('#kx').onclick = () => d.close();
  const upd = () => {
    const n = toRupiah($('#kn').value), u = $('#ku').value.trim().replace(/^@/, '');
    $('#kpv').innerHTML = n !== null && n > 0 ? `Kirim <b>${esc(saldoTxt(n))}</b>${u ? ' ke <b>@' + esc(u) + '</b>' : ''}${owner ? '' : ` · fee ${rupiah(kFee(n))} · total dipotong <b>${rupiah(n + kFee(n))}</b>`}` : '&nbsp;';
  };
  $('#kn').oninput = upd; $('#ku').oninput = upd;
  $('#kForm').onsubmit = async e => {
    e.preventDefault();
    const n = toRupiah($('#kn').value), u = await idUser($('#ku').value);
    const er = t => { $('#ke').textContent = t; $('#kgo').disabled = false; };
    if (!u) return er('Isi username atau ID penerima.');
    if (n === null || n <= 0) return er('Isi nominal yang benar.');
    if (!owner && n < KM) return er(`Minimal kirim ${saldoTxt(KM)}.`);
    if (!owner && n + kFee(n) > (SALDO.saldo || 0)) return er(`Saldo tidak cukup. Butuh ${rupiah(n + kFee(n))} (nominal + fee 0,4%).`);
    if (!(await konfirm(`Kirim ${saldoTxt(n)} ke @${u}${owner ? '' : ` dengan fee ${rupiah(kFee(n))} (total dipotong ${rupiah(n + kFee(n))})`}? Tidak bisa dibatalkan.`))) return;
    $('#ke').textContent = ''; $('#kgo').disabled = true;
    try {
      const r = await rpc('saldo_kirim', { p_token: tokenNow(), p_username: u, p_nominal: n, p_catatan: $('#kc').value.trim() });
      if (r.error) {
        if (r.error === 'sesi_habis' && !owner) { saveChat(null); SALDO.saldo = null; saldoRender(); d.close(); return needLogin('Sesi habis. Masuk lagi untuk mengirim saldo.'); }
        return er(kErr(r));
      }
      if (typeof r.saldo === 'number') { SALDO.saldo = r.saldo; SALDO.kh = (SALDO.kh || 0) + n; saldoRender(); }
      dlg('kirimDlg', `<h2>Terkirim ✅</h2><p class="pay-sum"><b>${esc(saldoTxt(r.nominal))}</b> ke <b>@${esc(r.ke)}</b></p>${r.fee ? `<p class="hint">Fee 0,4%: ${rupiah(r.fee)} · total dipotong ${rupiah(r.total)}</p>` : ''}
        ${typeof r.saldo === 'number' ? `<p class="pay-sum">Saldo sekarang: <b>${esc(saldoTxt(r.saldo))}</b></p><p class="hint">Sisa batas kirim hari ini: ${esc(saldoTxt(Math.max(0, r.sisa_hari)))}</p>` : ''}
        ${trxBox(r.kode)}<div class="row"><button type="button" class="btn" id="kclose">Tutup</button></div>`, 'pay');
      $('#kclose').onclick = () => closeDlg('kirimDlg');
    } catch (x) { er('Gagal mengirim. Coba lagi.'); }
  };
  $('#ku').focus();
}

/* ---------- baris riwayat (dipakai pembeli dan Owner) ---------- */
function trxLi(x, owner) {
  const beli = x.jenis === 'beli';
  const ok = x.status === 'lunas' || x.status === 'sukses';
  const sign = beli ? '' : (x.nominal < 0 ? '−' : '+');
  const meta = beli ? (x.metode === 'saldo' ? 'Saldo Mochi' : 'QRIS' + (x.fee ? ', fee ' + rupiah(x.fee) : '')) : x.jenis === 'topup' ? 'QRIS' : (x.jenis === 'kirim' || x.jenis === 'terima') ? 'Transfer' + (x.fee ? ', fee ' + rupiah(x.fee) : '') : 'Owner';
  const acts = [];
  if (owner && x.jenis === 'topup' && x.status !== 'sukses') acts.push(`<button type="button" class="mini" data-act="lunas" data-k="${esc(x.kode)}">Tandai masuk</button>`);
  if (!owner && (beli ? x.status !== 'lunas' : x.jenis === 'topup' && x.status !== 'sukses')) acts.push(`<button type="button" class="mini" data-act="lapor" data-k="${esc(x.kode)}">Lapor admin</button>`);
  if (!owner && x.jenis === 'topup' && x.status !== 'sukses') acts.push(`<button type="button" class="mini" data-act="cek" data-k="${esc(x.kode)}">${x.status === 'menunggu' ? 'Lanjutkan' : 'Cek'}</button>`);
  if (!owner && beli && x.ref) acts.push(`<button type="button" class="mini" data-act="lihat" data-ref="${esc(x.ref)}">${x.status === 'lunas' ? 'Lihat pesan' : x.status === 'menunggu' ? 'Lanjutkan' : 'Cek'}</button>`);
  return `<li class="ord"><div>
    ${owner ? `<small class="who">${esc(x.username || '?')} · ${esc(x.email || 'tanpa email')}</small><br>` : ''}
    <b>${esc(x.nama)}</b><br>
    <small><span class="${ok && !beli && x.nominal > 0 ? 'plus' : ''}">${sign}${rupiah(Math.abs(x.nominal))}</span> · ${esc(meta)} · ${esc(fmtTime(x.waktu))} · <span class="badge ${esc(x.status)}">${esc(TRX_ST[x.status] || x.status)}</span></small><br>
    <small>ID transaksi: <code>${esc(x.kode)}</code>${owner && x.gateway_id ? ` · ID invoice: <code>${esc(x.gateway_id)}</code>` : ''}${x.saldo_setelah !== null && x.saldo_setelah !== undefined ? ` · saldo setelah ${esc(fmtK(x.saldo_setelah))}k` : ''}</small>
  </div>${acts.length ? `<div class="ord-act">${acts.join('')}</div>` : ''}</li>`;
}

/* ---------- menu Saldo Mochi (riwayat milik sendiri) ---------- */
async function saldoMenu() {
  if (!chat && isOwner()) return saldoUsers();
  if (!chat) return needLogin('Masuk atau daftar dulu untuk melihat Saldo Mochi dan riwayatnya.');
  const d = dlg('saldoDlg', `<h2>Saldo Mochi</h2><p class="saldo-big" id="sbig">…</p>
    <div class="row"><button type="button" class="btn ghost" id="sclose">Tutup</button><button type="button" class="btn ghost" id="skirim">Kirim saldo</button><button type="button" class="btn" id="stop">+ Top-up</button></div>
    <p class="warn">⚠️ ${esc(TOP_NOTE)}</p>
    <h3>Riwayat top-up &amp; pembelian</h3><div id="shist"><p class="note">Memuat…</p></div>`, 'wide');
  $('#sclose').onclick = () => d.close();
  $('#stop').onclick = () => { d.close(); saldoTopup(); };
  $('#skirim').onclick = () => { d.close(); saldoKirim(); };
  const draw = async () => {
    try {
      await saldoRefresh();
      const big = $('#sbig'); if (big) big.textContent = SALDO.saldo === null ? '…' : saldoTxt(SALDO.saldo);
      const a = await rpc('saldo_riwayat', { p_token: chat.token, p_batas: 100 });
      if (!Array.isArray(a)) throw new Error('bad');
      $('#shist').innerHTML = a.length ? `<ul class="ord-list">${a.map(x => trxLi(x, false)).join('')}</ul>` : '<p class="note">Belum ada top-up atau pembelian.</p>';
    } catch (e) { const h = $('#shist'); if (h) h.innerHTML = '<p class="err">Gagal memuat. Pastikan saldo-setup.sql sudah dijalankan.</p>'; }
  };
  d.onclick = async e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    if (b.dataset.act === 'lihat') { d.close(); return openOrder(b.dataset.ref); }
    if (b.dataset.act === 'cek') { d.close(); return saldoCekTopup(b.dataset.k); }
    if (b.dataset.act === 'lapor') { d.close(); return dmAdmin(`Halo admin, ada masalah dengan transaksi ${b.dataset.k}.\nMasalahnya: `); }
  };
  draw();
}

/* ---------- menu User (khusus Owner) ---------- */
function saldoUsers() {
  if (!isOwner()) return;
  const d = dlg('usrDlg', '<h2>User</h2><div id="usrBody"><p class="note">Memuat…</p></div>', 'wide');
  let cari = '';
  const close = '<div class="row"><button type="button" class="btn ghost" id="usrClose">Tutup</button></div>';
  const bindX = () => { const b = $('#usrClose'); if (b) b.onclick = () => d.close(); };
  const listView = async () => {
    $('#usrBody').innerHTML = '<p class="note">Memuat…</p>';
    try {
      const a = await rpc('saldo_owner_user', { p_cari: (await idUser(cari)) || null, p_batas: 100 });
      if (!Array.isArray(a)) throw new Error('bad');
      $('#usrBody').innerHTML = `<div class="qgw"><small>Saldo gateway QRIS (pribadi, hanya owner)</small><b id="usrGw" style="white-space:pre-line">…</b><button type="button" class="mini" id="usrGwRef">Segarkan</button><button type="button" class="mini" id="usrGwKey">Atur API key</button></div>
        <form id="usrCari" class="usr-cari"><input id="usrQ" type="search" placeholder="Cari username / email / ID (#5)" value="${esc(cari)}" autocomplete="off"><button class="mini">Cari</button></form>
        <div class="row"><button type="button" class="mini" data-act="semua">Semua transaksi</button></div>
        <ul class="ord-list">${a.map(u => `<li class="ord"><div><b>${esc(u.username)}</b> <span class="idk" data-uid="${u.id}"></span><br><small>${esc(u.email || '(tanpa email)')}</small><br>
          <small>Saldo: <b>${esc(saldoTxt(u.saldo))}</b> (${rupiah(u.saldo)})</small><br>
          <small>Top-up: ${u.topup_n}× ${rupiah(u.topup_total)} · Beli: ${u.beli_n}× ${rupiah(u.beli_total)}</small></div>
          <div class="ord-act"><button type="button" class="mini" data-act="riwayat" data-u="${esc(u.username)}">Riwayat</button><button type="button" class="mini" data-act="role" data-u="${esc(u.username)}">Role</button><button type="button" class="mini" data-act="atur" data-u="${esc(u.username)}">Atur saldo</button></div></li>`).join('') || '<li class="note">Tidak ada user.</li>'}</ul>${close}`;
      bindX();
      const gw = async () => { const el = $('#usrGw'); if (!el) return; el.textContent = '…'; try { el.textContent = await qrisSaldoTxt(); } catch (x) { el.textContent = x.message; } };
      $('#usrGwRef').onclick = gw; gw();
      $('#usrGwKey').onclick = () => { if (typeof openCfg === 'function') openCfg(); };
      $('#usrCari').onsubmit = e => { e.preventDefault(); cari = $('#usrQ').value.trim(); listView(); };
    } catch (e) { $('#usrBody').innerHTML = `<p class="err">Gagal memuat. Login owner lagi dan pastikan saldo-setup.sql sudah dijalankan.</p>${close}`; bindX(); }
  };
  const histView = async u => {
    $('#usrBody').innerHTML = '<p class="note">Memuat…</p>';
    try {
      const a = await rpc('saldo_owner_riwayat', { p_username: u || null, p_batas: 200 });
      if (!Array.isArray(a)) throw new Error('bad');
      $('#usrBody').innerHTML = `<div class="row"><button type="button" class="mini" data-act="kembali">← User</button></div><h3>${u ? 'Riwayat ' + esc(u) : 'Semua transaksi'}</h3>
        ${a.length ? `<ul class="ord-list">${a.map(x => trxLi(x, true)).join('')}</ul>` : '<p class="note">Belum ada transaksi.</p>'}${close}`;
      bindX(); d.dataset.u = u || '';
    } catch (e) { $('#usrBody').innerHTML = `<p class="err">Gagal memuat.</p>${close}`; bindX(); }
  };
  d.onclick = async e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'semua') return histView('');
    if (act === 'riwayat') return histView(b.dataset.u);
    if (act === 'kembali') return listView();
    if (act === 'role') return openAtur(b.dataset.u);
    if (act === 'lunas') {
      if (!(await konfirm('Tandai top-up ini sudah masuk? Pastikan uang sudah masuk di gateway QRIS. Saldo user akan bertambah (hanya sekali).'))) return;
      try { const r = await rpc('saldo_owner_lunaskan_topup', { p_kode: b.dataset.k }); if (r.error) throw new Error(); await histView(d.dataset.u || ''); } catch (x) { kabar('Gagal menandai.'); }
      return;
    }
    if (act === 'atur') {
      const s = prompt(`Ubah saldo @${b.dataset.u}. Isi jumlah, contoh 5k (tambah) atau -2k (kurangi):`); if (!s) return;
      const neg = /^\s*-/.test(s), n = toRupiah(s.replace(/^\s*[-+]/, ''));
      if (n === null || n === 0) return kabar('Jumlah tidak valid.');
      const cat = prompt('Catatan (mis. top-up tidak masuk, ID TU-xxxx):', '') || '';
      if (!(await konfirm(`${neg ? 'Kurangi' : 'Tambah'} saldo @${b.dataset.u} sebesar ${rupiah(n)}?`))) return;
      try {
        const r = await rpc('saldo_owner_sesuaikan', { p_username: b.dataset.u, p_nominal: neg ? -n : n, p_catatan: cat });
        if (r.error) return kabar(r.error === 'saldo_tidak_cukup' ? 'Saldo user tidak cukup untuk dikurangi.' : 'Gagal: ' + r.error);
        kabar('Berhasil. Saldo sekarang ' + saldoTxt(r.saldo) + '\nID transaksi: ' + r.kode); listView();
      } catch (x) { kabar('Gagal mengubah saldo.'); }
    }
  };
  listView();
}

/* ---------- pasang ---------- */
$('#saldoInfo').onclick = saldoMenu;
$('#saldoPlus').onclick = saldoTopup;
$('#userBtn').onclick = saldoUsers;
$('#chatDlg').addEventListener('close', () => { saldoRefresh(); });
saldoRoute(location.hash);
saldoRefresh();
window.addEventListener('hashchange', () => { saldoRoute(location.hash); if (chat && SALDO.saldo === null) saldoRefresh(); });
