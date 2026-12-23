/* PANGGILAN SUARA + ROOM VOICE (v29). Butuh call-setup.sql. Audio WebRTC langsung antar peserta; database hanya untuk sinyal.
   Memakai: rpc, tokenNow, isOwner, dlg, esc, avaHtml, loadPps, useDb, $, cfg (app.js), dmLogged + openDm (dm.js), needLogin (saldo.js). */
'use strict';

const CALL = {
  kode: null, jenis: '', nama: '', publik: false, uid: null, aku: 0, peserta: [], peers: {}, stream: null, muted: false,
  last: 0, timer: 0, q: Promise.resolve(), offering: new Set(), sig: '', fails: 0, t0: 0, ice: null, iceT: 0, iceFail: 0, turn: false, retry: {}, hinted: false,
  lv: {}, ctx: null, lvTimer: 0, ringTimer: 0, ringItem: null, seen: new Set(), vcTimer: 0
};
const VC = { want: false };
const POP = typeof HTMLElement.prototype.showPopover === 'function';
/* v204: beda jaringan (HP wifi <-> HP data seluler) hampir selalu butuh server TURN (relay), karena data seluler (CGNAT) tidak bisa disambung langsung hanya dengan STUN.
   TURN diambil otomatis dari Edge Function "turn-cred" (supabase-functions/turn-cred; Metered atau Cloudflare), atau statis lewat config.js: TURN_URL (boleh banyak, pisah koma), TURN_USER, TURN_PASS. */
const turnStatis = () => String(cfg.TURN_URL || '').split(',').map(x => x.trim()).filter(Boolean).map(u => ({ urls: u, username: cfg.TURN_USER || '', credential: cfg.TURN_PASS || '' }));
const adaTurn = l => l.some(x => [].concat(x.urls || []).some(u => /^turns?:/i.test(u)));
const rtcCfg = () => {
  const ice = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }].concat(CALL.ice || [], turnStatis());
  CALL.turn = adaTurn(ice);
  return { iceServers: ice, iceCandidatePoolSize: 2 };
};
/* ambil kredensial TURN (sekali per ~20 menit; kalau fungsi belum dipasang / gagal, dicoba lagi paling cepat 2 menit kemudian dan panggilan tetap jalan tanpa TURN) */
async function callIceLoad() {
  const now = Date.now();
  if (CALL.ice && now - CALL.iceT < 20 * 60000) return;
  if (!CALL.ice && CALL.iceFail && now - CALL.iceFail < 120000) return;
  const base = String(cfg.SUPABASE_URL || '').replace(/\/+$/, ''); if (!base) return;
  try {
    const r = await fetch(base + '/functions/v1/turn-cred', { cache: 'no-store', signal: AbortSignal.timeout(4500) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const l = (Array.isArray(j.ice) ? j.ice : []).filter(x => x && x.urls);
    if (!l.length) throw new Error('kosong');
    CALL.ice = l; CALL.iceT = now; CALL.iceFail = 0;
  } catch (e) { CALL.iceFail = now; }
}
const callErr = r => ({
  sesi_habis: 'Sesi habis. Masuk lagi.', diblokir: 'Akun sedang diblokir, tidak bisa menelepon.', user_tidak_ada: 'Username tidak ditemukan.',
  tidak_bisa_diri_sendiri: 'Tidak bisa menelepon diri sendiri.', bukan_anggota: 'Kamu bukan anggota grup ini.', terlalu_sering: 'Terlalu sering membuat panggilan. Coba lagi nanti.',
  room_tidak_ada: 'Room / panggilan tidak ditemukan atau sudah berakhir.', penuh: 'Room penuh (maks 8 peserta).', tidak_boleh: 'Kamu tidak boleh masuk panggilan ini.',
  jenis_tidak_valid: 'Jenis panggilan tidak valid.'
}[r.error] || 'Gagal. Pastikan call-setup.sql sudah dijalankan.');

/* ---------- tampil di atas dialog (top layer) ---------- */
function showTop(el) { if (POP) { try { if (!el.matches(':popover-open')) el.showPopover(); return; } catch (e) { /* jatuh ke hidden */ } } el.hidden = false; }
function hideTop(el) { if (POP) { try { if (el.matches(':popover-open')) el.hidePopover(); } catch (e) { /* abaikan */ } } el.hidden = true; if (POP) el.hidden = false; }
function callToast(msg) {
  if (!msg) return;
  const t = document.createElement('div'); t.className = 'call-toast'; t.textContent = msg;
  if (POP) t.setAttribute('popover', 'manual');
  document.body.appendChild(t); showTop(t); setTimeout(() => { try { if (POP) t.hidePopover(); } catch (e) { /* abaikan */ } t.remove(); }, 3200);
}

/* ---------- mikrofon ---------- */
async function callMic() {
  if (CALL.stream) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof RTCPeerConnection === 'undefined') { kabar('Browser ini belum mendukung panggilan suara (butuh HTTPS, mikrofon, dan WebRTC).'); return false; }
  try { CALL.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); return true; }
  catch (e) { kabar('Izin mikrofon ditolak atau mikrofon tidak tersedia. Aktifkan izin mikrofon lalu coba lagi.'); return false; }
}
function callStopMic() { if (CALL.stream) { CALL.stream.getTracks().forEach(t => t.stop()); CALL.stream = null; } }

/* ---------- mulai / gabung ---------- */
async function callStart(jenis, args) {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk menelepon.');
  if (CALL.kode) { callOpenUi(); return; }
  if (!(await callMic())) return;
  await callIceLoad();
  try {
    const r = await rpc('call_buat', Object.assign({ p_token: tokenNow(), p_jenis: jenis }, args));
    if (r.error) { callStopMic(); kabar(callErr(r)); return; }
    callEnter(r);
  } catch (e) { callStopMic(); kabar('Gagal memulai panggilan. Pastikan call-setup.sql sudah dijalankan.'); }
}
async function callJoin(kode) {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk masuk panggilan.');
  if (CALL.kode) { callOpenUi(); return; }
  if (!(await callMic())) return;
  await callIceLoad();
  try {
    const r = await rpc('call_gabung', { p_token: tokenNow(), p_kode: kode });
    if (r.error) { callStopMic(); kabar(callErr(r)); return; }
    callEnter(r);
  } catch (e) { callStopMic(); kabar('Gagal masuk panggilan. Pastikan call-setup.sql sudah dijalankan.'); }
}
function callEnter(r) {
  CALL.kode = r.kode; CALL.jenis = r.jenis; CALL.nama = r.nama; CALL.publik = !!r.publik; CALL.last = r.sinyal_mulai || 0;
  CALL.muted = false; CALL.fails = 0; CALL.t0 = Date.now(); CALL.sig = ''; CALL.peserta = []; CALL.uid = null; CALL.retry = {}; CALL.hinted = false;
  CALL.stream.getAudioTracks().forEach(t => { t.enabled = true; });
  try { CALL.ctx = CALL.ctx || new (window.AudioContext || window.webkitAudioContext)(); CALL.ctx.resume(); } catch (e) { /* tanpa indikator bicara */ }
  hideTop($('#callRing')); CALL.ringItem = null;
  callOpenUi(); callPills(); callTick();
}
async function callEnd(msg, skipRpc) {
  const kode = CALL.kode; if (!kode) return;
  clearTimeout(CALL.timer); CALL.kode = null;
  Object.keys(CALL.peers).forEach(closePeer);
  callStopMic(); stopLevels();
  document.querySelectorAll('audio.call-aud').forEach(a => a.remove());
  const d = document.getElementById('callDlg'); if (d && d.open) d.close();
  callPills(); callToast(msg);
  if (!skipRpc) { try { await rpc('call_keluar', { p_token: tokenNow(), p_kode: kode }); } catch (e) { /* server akan menganggap keluar setelah 20 detik */ } }
  if (!document.hidden) callMasukLoop();
}

/* ---------- WebRTC ---------- */
function closePeer(uid) {
  const P = CALL.peers[uid]; if (!P) return;
  try { P.pc.close(); } catch (e) { /* abaikan */ }
  if (P.audio) P.audio.remove();
  delete CALL.peers[uid]; delete CALL.lv[uid];
}
function peerFor(uid) {
  let P = CALL.peers[uid]; if (P) return P;
  const pc = new RTCPeerConnection(rtcCfg());
  P = { pc, uid, audio: null, pend: [], remote: false, state: 'new', t0: Date.now() };
  CALL.stream.getTracks().forEach(t => pc.addTrack(t, CALL.stream));
  pc.onicecandidate = e => { if (e.candidate) callSig(uid, 'ice', JSON.stringify(e.candidate)); };
  pc.ontrack = e => attachAudio(P, e.streams[0] || new MediaStream([e.track]));
  pc.onconnectionstatechange = () => { P.state = pc.connectionState; callStates(); if (P.state === 'failed') callRetry(uid, P); };
  CALL.peers[uid] = P; return P;
}
/* v204: koneksi ke satu peserta gagal -> buang lalu buat ulang otomatis (maks 3x); peserta yang lebih baru yang menawarkan lagi lewat reconcile() */
function callRetry(uid, P) {
  if (CALL.peers[uid] !== P || !CALL.kode) return;
  const pp = CALL.peserta.find(x => x.uid === uid); if (pp && pp.id > CALL.aku) return;   // peserta ini lebih baru: dialah yang menawarkan ulang
  const n = CALL.retry[uid] = (CALL.retry[uid] || 0) + 1;
  if (n > 3) {
    if (!CALL.hinted) { CALL.hinted = true; callToast(CALL.turn ? 'Tidak bisa tersambung ke peserta. Coba ganti jaringan (wifi / data) atau masuk ulang.' : 'Jaringan kalian saling memblokir koneksi langsung (wifi vs data seluler). Owner perlu memasang server TURN: lihat README v204.'); }
    return;
  }
  closePeer(uid);
}
const callSig = (uid, tipe, isi) => rpc('call_sinyal', { p_token: tokenNow(), p_kode: CALL.kode, p_ke: uid, p_tipe: tipe, p_isi: isi }).catch(() => {});
async function flushIce(P) { P.remote = true; for (const c of P.pend.splice(0)) { try { await P.pc.addIceCandidate(c); } catch (e) { /* abaikan */ } } }
async function offerTo(uid) {
  const P = peerFor(uid);
  const o = await P.pc.createOffer(); await P.pc.setLocalDescription(o);
  await callSig(uid, 'offer', JSON.stringify(P.pc.localDescription));
}
async function onSignal(s) {
  if (!CALL.kode || !CALL.stream) return;
  const uid = Number(s.dari);
  if (s.tipe === 'offer') {
    closePeer(uid);
    const P = peerFor(uid);
    await P.pc.setRemoteDescription(JSON.parse(s.isi)); await flushIce(P);
    const a = await P.pc.createAnswer(); await P.pc.setLocalDescription(a);
    await callSig(uid, 'answer', JSON.stringify(P.pc.localDescription));
  } else if (s.tipe === 'answer') {
    const P = CALL.peers[uid]; if (!P || P.pc.signalingState !== 'have-local-offer') return;
    await P.pc.setRemoteDescription(JSON.parse(s.isi)); await flushIce(P);
  } else {
    const P = CALL.peers[uid]; if (!P) return;
    const c = JSON.parse(s.isi);
    if (P.remote) { try { await P.pc.addIceCandidate(c); } catch (e) { /* abaikan */ } } else P.pend.push(c);
  }
}
// peserta lebih baru yang menawarkan (offer) ke peserta lebih lama, jadi tidak pernah bentrok
function reconcile() {
  const ids = new Set(CALL.peserta.map(p => p.uid));
  Object.keys(CALL.peers).forEach(u => { if (!ids.has(+u)) closePeer(u); });
  for (const p of CALL.peserta) {
    if (p.uid === CALL.uid || CALL.peers[p.uid] || CALL.offering.has(p.uid)) continue;
    if (p.id < CALL.aku) {
      CALL.offering.add(p.uid);
      offerTo(p.uid).catch(() => {}).finally(() => CALL.offering.delete(p.uid));
    }
  }
}
function attachAudio(P, stream) {
  if (!P.audio) { const a = document.createElement('audio'); a.className = 'call-aud'; a.autoplay = true; a.playsInline = true; document.body.appendChild(a); P.audio = a; }
  P.audio.srcObject = stream; P.audio.play().catch(() => {});
  watchLevel(P.uid, stream);
}

/* ---------- indikator sedang bicara ---------- */
function watchLevel(uid, stream) {
  try {
    CALL.ctx = CALL.ctx || new (window.AudioContext || window.webkitAudioContext)();
    const an = CALL.ctx.createAnalyser(); an.fftSize = 256;
    CALL.ctx.createMediaStreamSource(stream).connect(an);
    CALL.lv[uid] = { an, buf: new Uint8Array(an.frequencyBinCount) };
    if (!CALL.lvTimer) CALL.lvTimer = setInterval(levels, 200);
  } catch (e) { /* abaikan */ }
}
function levels() {
  for (const uid of Object.keys(CALL.lv)) {
    const L = CALL.lv[uid]; L.an.getByteFrequencyData(L.buf);
    let s = 0; for (let i = 0; i < L.buf.length; i++) s += L.buf[i];
    const el = document.querySelector(`.call-tile[data-uid="${uid}"]`); if (el) el.classList.toggle('speaking', s / L.buf.length > 16);
  }
}
function stopLevels() { clearInterval(CALL.lvTimer); CALL.lvTimer = 0; CALL.lv = {}; if (CALL.ctx) { try { CALL.ctx.close(); } catch (e) { /* abaikan */ } CALL.ctx = null; } }

/* ---------- sinkron tiap detik ---------- */
async function callTick() {
  clearTimeout(CALL.timer);
  if (!CALL.kode) return;
  const kode = CALL.kode;
  try {
    const r = await rpc('call_sync', { p_token: tokenNow(), p_kode: kode, p_setelah: CALL.last, p_mic: CALL.muted });
    if (CALL.kode !== kode) return;
    if (r.error) {
      if (['bukan_peserta', 'room_tidak_ada', 'sesi_habis'].includes(r.error)) return callEnd(r.error === 'sesi_habis' ? 'Sesi habis' : 'Panggilan berakhir', true);
      throw new Error(r.error);
    }
    if (r.status === 'selesai') return callEnd('Panggilan berakhir', true);
    CALL.fails = 0; CALL.uid = r.uid; CALL.aku = r.aku; CALL.peserta = r.peserta; CALL.nama = r.nama;
    (r.sinyal || []).forEach(s => { CALL.last = Math.max(CALL.last, s.id); CALL.q = CALL.q.then(() => onSignal(s)).catch(() => {}); });
    reconcile(); callRender();
  } catch (e) { if (++CALL.fails >= 20) return callEnd('Koneksi ke server terputus', false); }
  if (CALL.kode === kode) CALL.timer = setTimeout(callTick, 1000);
}

/* ---------- tampilan panggilan ---------- */
const callClock = () => { const s = Math.floor((Date.now() - CALL.t0) / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
function callPills() { document.querySelectorAll('.call-pill').forEach(b => { b.hidden = !CALL.kode; }); }
function callOpenUi() {
  if (!CALL.kode) return;
  const d = dlg('callDlg', `<div class="call-top"><button type="button" class="chat-x" id="callMin" aria-label="Kecilkan panggilan">⌄</button><div class="call-ttl"><b id="callNama"></b><small id="callSub"></small></div></div>
    <div class="call-share" id="callShare"></div>
    <div class="call-grid" id="callGrid"></div>
    <div class="call-ctl"><button type="button" class="call-b" id="callMute" aria-pressed="false"><i>🎤</i><span>Mic</span></button><button type="button" class="call-b end" id="callEnd"><i>📞</i><span>Akhiri</span></button></div>`, 'call');
  $('#callMin').onclick = () => d.close();
  $('#callMute').onclick = () => {
    CALL.muted = !CALL.muted;
    if (CALL.stream) CALL.stream.getAudioTracks().forEach(t => { t.enabled = !CALL.muted; });
    callRender(true);
  };
  $('#callEnd').onclick = () => callEnd('Panggilan diakhiri');
  CALL.sig = ''; callRender(true);
}
function callRender(force) {
  const grid = document.getElementById('callGrid'); if (!grid || !CALL.kode) return;
  $('#callNama').textContent = CALL.jenis === 'pribadi' ? 'Panggilan pribadi' : CALL.nama;
  const alone = CALL.peserta.length < 2;
  $('#callSub').textContent = CALL.jenis === 'pribadi' && alone ? 'Memanggil… menunggu diangkat' : `${CALL.peserta.length} peserta · ${callClock()}`;
  const mb = $('#callMute'); mb.classList.toggle('off', CALL.muted); mb.setAttribute('aria-pressed', String(CALL.muted)); mb.querySelector('i').textContent = CALL.muted ? '🔇' : '🎤'; mb.querySelector('span').textContent = CALL.muted ? 'Mic mati' : 'Mic';
  const sh = $('#callShare');
  sh.innerHTML = CALL.jenis === 'room' ? `Kode room: <b class="call-kode">${esc(CALL.kode)}</b> <button type="button" class="mini" id="callCopy">Salin</button> <small>${CALL.publik ? 'Publik' : 'Privat (hanya yang punya kode)'}</small>` : '';
  const cp = $('#callCopy'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(CALL.kode); cp.textContent = 'Tersalin!'; } catch (e) { prompt('Kode room:', CALL.kode); } };
  const sig = CALL.peserta.map(p => p.uid + ':' + (p.mic ? 1 : 0)).join('|') + (CALL.muted ? 'm' : '');
  if (force || sig !== CALL.sig) {
    CALL.sig = sig;
    grid.innerHTML = CALL.peserta.map(p => `<div class="call-tile" data-uid="${p.uid}">${avaHtml(p.uid, p.nama)}<b>${esc(p.nama)}${p.uid === CALL.uid ? ' (kamu)' : ''}</b><small class="call-st" data-st="${p.uid}"></small>${(p.uid === CALL.uid ? CALL.muted : p.mic) ? '<span class="call-mm" title="Mic mati">🔇</span>' : ''}</div>`).join('');
    try { loadPps(CALL.peserta.filter(p => p.pv > 0).slice(0, 20).map(p => ({ uid: p.uid, pv: p.pv }))); } catch (e) { /* foto menyusul */ }
    if (CALL.uid !== null && CALL.stream && !CALL.lv[CALL.uid]) watchLevel(CALL.uid, CALL.stream);
  }
  callStates();
}
function callStates() {
  document.querySelectorAll('.call-st').forEach(el => {
    const uid = +el.dataset.st;
    if (uid === CALL.uid) { el.textContent = ''; return; }
    const P = CALL.peers[uid];
    el.textContent = !P ? 'menghubungkan…' : ({ connected: 'terhubung', connecting: (Date.now() - P.t0 > 12000 ? 'masih mencoba…' : 'menghubungkan…'), new: (Date.now() - P.t0 > 12000 ? 'masih mencoba…' : 'menghubungkan…'), failed: 'gagal terhubung', disconnected: 'terputus', closed: 'terputus' }[P.state] || '');
  });
}
setInterval(() => { if (CALL.kode && document.getElementById('callGrid') && document.getElementById('callDlg').open) { $('#callSub').textContent = (CALL.jenis === 'pribadi' && CALL.peserta.length < 2) ? 'Memanggil… menunggu diangkat' : `${CALL.peserta.length} peserta · ${callClock()}`; } }, 1000);

/* ---------- telepon masuk ---------- */
function ringHide() { hideTop($('#callRing')); CALL.ringItem = null; }
function ringShow(it) {
  CALL.ringItem = it;
  const el = $('#callRing');
  el.innerHTML = `${avaHtml(it.dari_uid, it.dari)}<div class="call-rt"><b>${esc(it.dari)}</b><small>${it.jenis === 'grup' ? 'Panggilan grup ' + esc(it.nama) : 'memanggilmu…'}</small></div>
    <button type="button" class="call-b ok" id="ringOk"><i>📞</i><span>${it.jenis === 'grup' ? 'Gabung' : 'Angkat'}</span></button><button type="button" class="call-b end" id="ringNo"><i>✕</i><span>${it.jenis === 'grup' ? 'Abaikan' : 'Tolak'}</span></button>`;
  $('#ringOk').onclick = () => { const k = it.kode; ringHide(); callJoin(k); };
  $('#ringNo').onclick = () => { CALL.seen.add(it.kode); ringHide(); rpc('call_tolak', { p_token: tokenNow(), p_kode: it.kode }).catch(() => {}); };
  try { loadPps([{ uid: it.dari_uid, pv: it.pv }].filter(x => x.pv > 0)); } catch (e) { /* abaikan */ }
  showTop(el);
  if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
}
async function callMasukLoop() {
  clearTimeout(CALL.ringTimer);
  if (useDb && dmLogged() && !CALL.kode && !document.hidden) {
    try {
      const r = await rpc('call_masuk', { p_token: tokenNow() });
      const list = (r.masuk || []).filter(x => !CALL.seen.has(x.kode));
      if (CALL.ringItem && !list.some(x => x.kode === CALL.ringItem.kode)) ringHide();
      if (!CALL.ringItem && list.length) ringShow(list[0]);
    } catch (e) { /* abaikan, coba lagi */ }
  }
  CALL.ringTimer = setTimeout(callMasukLoop, document.hidden ? 15000 : 4000);
}

/* ---------- panel Voice di Chat Global (geser / tab) ---------- */
const chatDlgEl = $('#chatDlg');
chatDlgEl.querySelector('.chat-head').insertAdjacentHTML('afterend', '<div class="chat-tabs" id="chatTabs"><button type="button" data-p="chat" class="on">💬 Chat</button><button type="button" data-p="voice">🎙 Voice</button></div>');
chatDlgEl.insertAdjacentHTML('beforeend', '<section id="vcPane" class="vc-pane" aria-label="Voice room"></section>');
function vcSet(on) {
  chatDlgEl.classList.toggle('vc-on', on);
  chatDlgEl.querySelectorAll('#chatTabs button').forEach(b => b.classList.toggle('on', (b.dataset.p === 'voice') === on));
  clearTimeout(CALL.vcTimer);
  if (on) { vcDraw(); vcPoll(); }
}
function vcDraw() {
  const p = $('#vcPane');
  if (!dmLogged()) {
    p.innerHTML = '<div class="vc-card"><h3>Voice room</h3><p>Masuk atau daftar dulu untuk memakai voice room.</p><button type="button" class="btn" id="vcLogin">Masuk / Daftar</button></div>';
    $('#vcLogin').onclick = () => vcSet(false);
    return;
  }
  p.innerHTML = `${CALL.kode ? `<div class="vc-card vc-now"><p>Kamu sedang di <b>${esc(CALL.jenis === 'pribadi' ? 'panggilan pribadi' : CALL.nama)}</b>${CALL.jenis === 'room' ? ' (' + esc(CALL.kode) + ')' : ''}.</p><div class="row"><button type="button" class="btn ghost" id="vcLeave">Keluar</button><button type="button" class="btn" id="vcOpen">Buka panggilan</button></div></div>` : ''}
    <div class="vc-card"><h3>Buat room voice</h3>
      <label class="fld">Nama room (opsional)<input id="vcName" maxlength="30" autocomplete="off"></label>
      <div class="g-row"><label class="chk"><input type="radio" name="vcpub" value="0" checked> Privat (lewat kode)</label><label class="chk"><input type="radio" name="vcpub" value="1"> Publik (muncul di daftar)</label></div>
      <button type="button" class="btn" id="vcMake">Buat room</button></div>
    <div class="vc-card"><h3>Gabung lewat kode</h3>
      <form id="vcJoinF" class="chat-send"><input id="vcKode" maxlength="8" placeholder="Kode room" autocapitalize="characters" autocomplete="off"><button class="btn">Gabung</button></form></div>
    <div class="vc-card"><h3>Room publik</h3><div id="vcList"><p class="note">Memuat…</p></div></div>
    <p class="hint">Suara langsung antar peserta (maks 8 orang), tidak direkam. Perlu izin mikrofon. Geser layar ke kanan untuk kembali ke Chat.</p>`;
  const lv = $('#vcLeave'); if (lv) lv.onclick = () => callEnd('Panggilan diakhiri');
  const op = $('#vcOpen'); if (op) op.onclick = callOpenUi;
  $('#vcMake').onclick = () => callStart('room', { p_nama: $('#vcName').value.trim(), p_publik: document.querySelector('input[name=vcpub]:checked').value === '1' });
  $('#vcJoinF').onsubmit = e => { e.preventDefault(); const k = $('#vcKode').value.trim(); if (k) callJoin(k); };
  $('#vcList').onclick = e => { const b = e.target.closest('button[data-k]'); if (b) callJoin(b.dataset.k); };
}
async function vcPoll() {
  clearTimeout(CALL.vcTimer);
  if (!chatDlgEl.classList.contains('vc-on') || !chatDlgEl.open) return;
  const l = $('#vcList');
  if (l && dmLogged()) {
    try {
      const r = await rpc('call_publik', { p_token: tokenNow() });
      const a = r.room || [], l2 = $('#vcList');
      if (l2) l2.innerHTML = a.length ? a.map(x => `<div class="g-pubrow"><span><b>${esc(x.nama)}</b> · ${esc(x.kode)} · ${x.jumlah}/${x.maks} · host ${esc(x.host)}</span><button type="button" class="mini" data-k="${esc(x.kode)}">Gabung</button></div>`).join('') : '<p class="note">Belum ada room publik yang aktif.</p>';
    } catch (e) { const l2 = $('#vcList'); if (l2) l2.innerHTML = '<p class="err">Gagal memuat. Pastikan call-setup.sql sudah dijalankan.</p>'; }
  }
  CALL.vcTimer = setTimeout(vcPoll, 4000);
}
$('#chatTabs').onclick = e => { const b = e.target.closest('button[data-p]'); if (b) vcSet(b.dataset.p === 'voice'); };
// geser kiri = Voice, geser kanan = Chat
let swX = 0, swY = 0, swOk = false;
chatDlgEl.addEventListener('touchstart', e => { const t = e.touches[0]; swX = t.clientX; swY = t.clientY; swOk = !e.target.closest('input,textarea,select,.stk-grid,audio,video'); }, { passive: true });
chatDlgEl.addEventListener('touchend', e => {
  if (!swOk) return;
  const t = e.changedTouches[0], dx = t.clientX - swX, dy = t.clientY - swY;
  if (Math.abs(dx) > 70 && Math.abs(dy) < 50) vcSet(dx < 0);
}, { passive: true });
// buka dari tombol 🎙 di atas, dan rapikan saat dialog menutup
new MutationObserver(() => {
  if (chatDlgEl.open) { if (VC.want) { VC.want = false; vcSet(true); } }
  else { chatDlgEl.classList.remove('vc-on'); chatDlgEl.querySelectorAll('#chatTabs button').forEach(b => b.classList.toggle('on', b.dataset.p === 'chat')); clearTimeout(CALL.vcTimer); }
}).observe(chatDlgEl, { attributes: true, attributeFilter: ['open'] });
const vcOpen = () => { VC.want = true; location.hash = '#globalchat'; };

/* ---------- pasang ---------- */
document.addEventListener('click', e => { if (e.target.closest('.call-pill')) callOpenUi(); });
const vcb = $('#vcBtn'); if (vcb) { vcb.hidden = !useDb; vcb.onclick = vcOpen; }
if (!POP) { const r = $('#callRing'); if (r) r.hidden = true; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && !CALL.kode) callMasukLoop(); });
callPills(); callMasukLoop();
