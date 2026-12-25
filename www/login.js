/* LOGIN (v163): halaman Login sendiri. Alamat: #login (juga bisa dibuka lewat /login), #login/daftar, #login/lupa.
   Isi: Masuk (username + password), Daftar (verifikasi email OTP), Lupa sandi (reset lewat OTP), dan kalau sudah masuk: kartu akun + Keluar.
   Tidak butuh SQL baru: memakai fungsi akun Chat yang sama (chat_masuk, chat_cek_daftar, chat_daftar_otp, chat_cek_lupa, chat_reset_sandi, chat_keluar).
   Dialog Chat lama tetap ada dan akunnya sama.
   Memakai dari app.js: $, app, esc, chat, saveChat, refreshMe, rpc, rawRpc, authHdr, cfg, CHAT_ERR, errTxt, chatMsg, MAIL_RE, isOwner, nameHtml, avaHtml, loadPps, updateHeader, route.
   Dari halaman lain: loginGo('pesan') membuka halaman ini lalu kembali ke halaman asal setelah berhasil masuk. */
'use strict';

const LG = { mode: 'masuk', otp: false, timer: 0 };
const LG_RESEND = 5;
const lgSs = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { return null; } };
function loginGo(pesan) {
  lgSs('lg_next', /^#login/.test(location.hash) ? null : (location.hash || '#')); lgSs('lg_msg', pesan || null);
  location.hash = '#login';
}
window.loginGo = loginGo;
const lgErr = m => { const e = $('#lgErr'); if (e) e.textContent = m || ''; };

function lgSelesai() {
  const n = lgSs('lg_next'); lgSs('lg_next', null); lgSs('lg_msg', null);
  if (typeof kabar === 'function') kabar('Berhasil masuk');
  if (typeof updateHeader === 'function') updateHeader();
  const to = n && !/^#login/.test(n) ? n : '#';
  if (location.hash === to || (to === '#' && (location.hash === '' || location.hash === '#'))) route(); else location.hash = to;
}

/* ---------- OTP ---------- */
async function lgSendOtp(mail) {
  const r = await fetch(cfg.SUPABASE_URL + '/auth/v1/otp', { method: 'POST', headers: authHdr(), body: JSON.stringify({ email: mail, create_user: true }) });
  if (!r.ok) {
    const t = await r.text(); let j = {}; try { j = JSON.parse(t) || {}; } catch (e) { /* abaikan */ }
    const code = String(j.error_code || j.code || ''), info = code + ' ' + String(j.msg || j.message || j.error_description || t || '');
    let m;
    if (r.status === 429 || /rate.?limit|security purposes/i.test(info)) m = 'Terlalu sering meminta kode. Tunggu sebentar lalu coba lagi.';
    else if (/signup|otp_disabled|not allowed/i.test(info)) m = 'Pendaftaran email dimatikan di Supabase. Aktifkan provider Email dan "Allow new users to sign up".';
    else if (/invalid/i.test(info) && r.status < 500) m = 'Email ditolak Supabase (tidak valid). Periksa penulisan emailnya.';
    else if (r.status >= 500 || /sending|smtp|unexpected_failure/i.test(info)) m = 'Supabase gagal mengirim email. Periksa SMTP (username dan App Password Gmail) dan template email di Supabase.';
    else m = 'Kode OTP gagal dikirim. Periksa emailnya atau coba lagi nanti.';
    lgErr(m + ' [' + (code || r.status) + ']'); return false;
  }
  lgOtpStep(true);
  $('#lgOtpInfo').textContent = 'Kode 6 digit dikirim ke ' + mail + '. Cek juga folder spam.';
  return true;
}
async function lgVerify(mail) {
  const v = await fetch(cfg.SUPABASE_URL + '/auth/v1/verify', { method: 'POST', headers: authHdr(), body: JSON.stringify({ type: 'email', email: mail, token: $('#lgOtp').value.replace(/\s/g, '') }) });
  if (!v.ok) { lgErr('Kode salah atau sudah kedaluwarsa. Periksa lagi atau kirim ulang kode.'); return null; }
  return (await v.json()).access_token || null;   // dipakai sekali, tidak disimpan
}
function lgCd(n) {
  const b = $('#lgResend'); clearInterval(LG.timer);
  const tick = () => { if (!b.isConnected) { clearInterval(LG.timer); return; } b.disabled = n > 0; b.textContent = n > 0 ? `Kirim ulang (${n})` : 'Kirim ulang kode'; if (n-- <= 0) clearInterval(LG.timer); };
  tick(); LG.timer = setInterval(tick, 1000);
}
const lgBtnText = () => LG.mode === 'masuk' ? 'Masuk' : !LG.otp ? 'Kirim kode OTP' : LG.mode === 'lupa' ? 'Verifikasi & ganti sandi' : 'Verifikasi & buat akun';
/* captcha hanya untuk Masuk dan Daftar (langkah isi data); tidak di Lupa sandi / langkah kode OTP */
function lgCapSync() { if (LG.cap) LG.cap.show(LG.mode === 'masuk' || (LG.mode === 'daftar' && !LG.otp)); }
function lgOtpStep(on) {
  LG.otp = on; clearInterval(LG.timer);
  ['#lgU', '#lgE', '#lgP', '#lgP2'].forEach(s => { $(s).readOnly = on; });
  $('#lgOtpWrap').hidden = !on; $('#lgOtp').required = on; $('#lgOtpBar').hidden = !on;
  if (!on) $('#lgOtpInfo').textContent = '';
  $('#lgBtn').textContent = lgBtnText();
  if (on) { $('#lgOtp').value = ''; lgCd(LG_RESEND); $('#lgOtp').focus(); }
  lgCapSync();
}
function lgMode(m) {
  const keep = LG.otp && m !== 'masuk' && m === LG.mode;
  LG.mode = m;
  const reg = m === 'daftar', lupa = m === 'lupa', otpMode = reg || lupa;
  $('#lgTabMasuk').setAttribute('aria-selected', String(m === 'masuk')); $('#lgTabDaftar').setAttribute('aria-selected', String(reg));
  $('#lgUWrap').hidden = lupa; $('#lgU').required = !lupa;
  $('#lgEWrap').hidden = !otpMode; $('#lgE').required = otpMode;
  $('#lgP2Wrap').hidden = !otpMode; $('#lgP2').required = otpMode;
  $('#lgPLbl').textContent = lupa ? 'Password baru' : 'Password';
  $('#lgP').autocomplete = otpMode ? 'new-password' : 'current-password';
  $('#lgLupa').hidden = m !== 'masuk'; $('#lgLupaBack').hidden = !lupa;
  if (!keep) lgOtpStep(false);
  $('#lgBtn').textContent = lgBtnText(); lgErr(''); lgCapSync(); if (LG.cap) LG.cap.refresh();
  $('#lgHint').textContent = reg ? 'Username 3–20 karakter (huruf, angka, _). Daftar wajib verifikasi email dengan kode OTP (satu email untuk satu akun).'
    : lupa ? 'Masukkan email akunmu dan password baru. Kode OTP dikirim ke email itu. Hanya akun yang didaftarkan dengan email yang bisa direset.'
      : 'Masuk cukup username + password, tanpa OTP. Belum punya akun? Pilih Daftar.';
}
async function lgSubmit(e) {
  e.preventDefault();
  const btn = $('#lgBtn'), u = $('#lgU').value.trim(), p = $('#lgP').value; lgErr('');
  if (LG.cap && (LG.mode === 'masuk' || (LG.mode === 'daftar' && !LG.otp))) { const m = LG.cap.cek(); if (m) return lgErr(m); }
  btn.disabled = true;
  try {
    let r;
    if (LG.mode === 'masuk') r = await rpc('chat_masuk', { p_username: u, p_password: p });
    else {
      const lupa = LG.mode === 'lupa', mail = $('#lgE').value.trim().toLowerCase();
      if (!LG.otp) {
        if (p !== $('#lgP2').value) return lgErr('Kedua password tidak sama.');
        if (p.length < 6) return lgErr(CHAT_ERR.password_pendek);
        if (!MAIL_RE.test(mail)) return lgErr(CHAT_ERR.email_tidak_valid);
        const c = lupa ? await rawRpc('chat_cek_lupa', { p_email: mail }) : await rawRpc('chat_cek_daftar', { p_username: u, p_email: mail });
        if (c.error) return lgErr(CHAT_ERR[c.error] || 'Gagal. Coba lagi.');
        await lgSendOtp(mail); return;
      }
      const tok = await lgVerify(mail); if (!tok) return;
      r = lupa ? await rawRpc('chat_reset_sandi', { p_email: mail, p_password: p }, tok) : await rawRpc('chat_daftar_otp', { p_username: u, p_password: p, p_email: mail }, tok);
    }
    if (r.error) return lgErr(typeof errTxt === 'function' ? errTxt(r) : (CHAT_ERR[r.error] || 'Gagal. Coba lagi.'));
    lgOtpStep(false); saveChat(r);
    try { await refreshMe(); } catch (x) { /* abaikan */ }
    if (chat) { try { loadPps([{ uid: chat.uid, pv: chat.pv }]); } catch (x) { /* abaikan */ } }
    lgSelesai();
  } catch (x) { lgErr(chatMsg(x)); }
  finally { btn.disabled = false; }
}

/* ---------- tampilan ---------- */
const lgBack = '<a class="back" href="#">Menu utama</a>';
function lgProfil() {
  const owner = isOwner();
  app.innerHTML = `${lgBack}<div class="an-head"><h1>Login</h1></div>
    <section class="lg-card lg-me">
      ${owner ? '<span class="ava lg-ava" aria-hidden="true">👑</span>' : avaHtml(chat.uid, chat.username)}
      <div class="lg-who"><b>${owner ? nameHtml(OWNER_NAME, 'owner') : nameHtml(chat.username, chat.role)}</b><small>${owner ? 'Mode Owner aktif' : 'Role: ' + esc(roleNama(chat.role)) + ' · sudah masuk'}</small></div>
      <div class="lg-btns">
        <a class="btn" href="${lgSs('lg_next') && !/^#login/.test(lgSs('lg_next')) ? esc(lgSs('lg_next')) : '#'}">${lgSs('lg_next') ? 'Lanjut' : 'Ke menu utama'}</a>
        <a class="btn" href="#globalchat">Chat global</a>
        <button type="button" class="btn ghost" id="lgOut">${owner ? 'Keluar dari Mode Owner' : 'Keluar'}</button>
      </div>
      ${owner ? '' : '<p class="hint">1 akun hanya bisa online di 1 perangkat. Kalau masuk di perangkat lain, perangkat ini otomatis keluar.</p>'}
    </section>`;
  if (!owner) { try { loadPps([{ uid: chat.uid, pv: chat.pv }]); } catch (e) { /* abaikan */ } }
  $('#lgOut').onclick = async () => {
    if (isOwner()) { $('#ownerBtn').click(); setTimeout(() => viewLogin(location.hash), 80); return; }
    const t = chat && chat.token; saveChat(null);
    try { await rpc('chat_keluar', { p_token: t }); } catch (e) { /* abaikan */ }
    if (typeof updateHeader === 'function') updateHeader();
    if (typeof route === 'function') route();
  };
}
function lgForm(mode) {
  const msg = lgSs('lg_msg');
  app.innerHTML = `${lgBack}<div class="an-head"><h1>Login</h1></div>
    <section class="lg-card">
      ${msg ? `<p class="hint lg-msg">${esc(msg)}</p>` : ''}
      <div class="tabs" role="tablist"><button type="button" role="tab" class="tab" id="lgTabMasuk" aria-selected="true">Masuk</button><button type="button" role="tab" class="tab" id="lgTabDaftar" aria-selected="false">Daftar</button></div>
      <form id="lgForm">
        <label class="fld" id="lgUWrap">Username<input id="lgU" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="20" required></label>
        <label class="fld" id="lgEWrap" hidden>Email<input id="lgE" type="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="254"></label>
        <label class="fld" id="lgPWrap"><span id="lgPLbl">Password</span><input id="lgP" type="password" autocomplete="current-password" maxlength="64" required></label>
        <label class="fld" id="lgP2Wrap" hidden>Ulangi password<input id="lgP2" type="password" autocomplete="new-password" maxlength="64"></label>
        <label class="lg-show"><input type="checkbox" id="lgShow"> Tampilkan password</label>
        <label class="fld" id="lgOtpWrap" hidden>Kode OTP dari email<input id="lgOtp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" pattern="[0-9 ]{6,10}" placeholder="6 digit"></label>
        <p class="hint" id="lgOtpInfo"></p>
        <div class="row" id="lgOtpBar" hidden><button type="button" class="mini" id="lgResend">Kirim ulang kode</button><button type="button" class="mini" id="lgBack">Ubah data</button></div>
        <div id="lgCap" hidden></div>
        <p class="err" id="lgErr" role="alert"></p>
        <button class="btn" id="lgBtn">Masuk</button>
        <div class="row"><button type="button" class="mini" id="lgLupa">Lupa sandi?</button><button type="button" class="mini" id="lgLupaBack" hidden>Kembali ke Masuk</button></div>
        <p class="hint" id="lgHint"></p>
      </form>
      <div class="lg-alt"><a class="mini" href="#">Lanjut tanpa login</a><button type="button" class="mini" id="lgOwner">Masuk sebagai Owner</button></div>
    </section>`;
  LG.otp = false;
  LG.cap = typeof capMount === 'function' ? capMount($('#lgCap')) : null;
  $('#lgTabMasuk').onclick = () => lgMode('masuk'); $('#lgTabDaftar').onclick = () => lgMode('daftar');
  $('#lgLupa').onclick = () => lgMode('lupa'); $('#lgLupaBack').onclick = () => lgMode('masuk');
  $('#lgForm').onsubmit = lgSubmit;
  $('#lgShow').onchange = e => { const t = e.target.checked ? 'text' : 'password'; $('#lgP').type = t; $('#lgP2').type = t; };
  $('#lgResend').onclick = async () => { lgErr(''); $('#lgResend').disabled = true; try { if (!await lgSendOtp($('#lgE').value.trim().toLowerCase())) lgCd(LG_RESEND); } catch (x) { lgErr(chatMsg(x)); lgCd(LG_RESEND); } };
  $('#lgBack').onclick = () => { lgErr(''); lgOtpStep(false); $(LG.mode === 'lupa' ? '#lgE' : '#lgU').focus(); };
  $('#lgOwner').onclick = () => { const b = $('#ownerBtn'); if (b) b.click(); };
  lgMode(mode); $(mode === 'lupa' ? '#lgE' : '#lgU').focus();
}
function viewLogin(h) {
  document.title = 'Login';
  clearInterval(LG.timer);
  if (chat || isOwner()) return lgProfil();
  const sub = (h || '').split('/')[1];
  lgForm(sub === 'daftar' ? 'daftar' : sub === 'lupa' ? 'lupa' : 'masuk');
}

/* app.js sudah menjalankan route() sebelum file ini dimuat: kalau halaman dibuka langsung di #login (atau lewat /login), arahkan ulang */
if (/^#login(\/|$)/.test(location.hash) && typeof route === 'function') route();
