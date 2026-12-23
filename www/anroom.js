/* ANIMELYN v74: Room Nobar (publik/private, chat, voice). Alamat: #anime/room. Buat room: bar Nobar di pemutar episode.
   Host mengatur putar/jeda/posisi/episode; penonton mengikuti. Nobar bareng Lover = level +42%.
   Voice memakai room panggilan bawaan (call.js + call-setup.sql). SQL: anime-v9 + anime-v10. Dipanggil dari animelyn.js: anRoomHook(v, E). */
'use strict';
Object.assign(AN_ERR, { kode_salah: 'Kode room tidak ditemukan.', room_tidak_ada: 'Room sudah ditutup.', bukan_anggota: 'Kamu belum bergabung di room ini.', terlalu_cepat: 'Pelan-pelan, kirim lagi sebentar.', pesan_kosong: 'Pesan kosong.', bukan_host: 'Hanya host yang bisa mengubah ini.' });
let anRoom = null, anRoomLoop = 0, anNbOpen = false;
try { anRoom = JSON.parse(sessionStorage.getItem('anime_room') || 'null'); } catch (e) { anRoom = null; }
const anRoomSet = r => { anRoom = r; try { r ? sessionStorage.setItem('anime_room', JSON.stringify(r)) : sessionStorage.removeItem('anime_room'); } catch (e) { /* abaikan */ } };
async function anRoomKeluar() { const r = anRoom; anRoomSet(null); anRoomLoop++; if (r) await anCall('anime_room_keluar', { p_room: r.id }, true); }
const anBonusTxt = b => b > 1 ? `Level +${Math.round((b - 1) * 100)}% lebih cepat${b >= 1.4 ? ' (nobar bareng Lover)' : ' (punya Lover)'}` : '';
async function anRoomJoin(kode) {
  const x = await anCall('anime_room_gabung', { p_kode: kode }, true);
  if (x.error) return anToast(anErrTxt(x));
  const R = x.room; anRoomSet({ id: R.id, kode: R.kode, host: R.host === myUid() }); location.hash = '#anime/e/' + R.episode_id;
}

function anRoomHook(v, E) {
  const info = document.querySelector('.an-pinfo'); if (!info) return;
  const wrap = document.createElement('div'); wrap.className = 'an-nbw' + (anNbOpen ? ' open' : '');
  wrap.innerHTML = `<button type="button" class="an-nbq" aria-label="Nobar" aria-expanded="${anNbOpen}">${anIcon('nobar')}</button><div class="an-nbp"><div class="an-nbc"><div class="notice an-nb" id="anNbIn"></div></div></div>`;
  info.insertAdjacentElement('beforebegin', wrap);
  const bar = wrap.querySelector('#anNbIn'), sq = wrap.querySelector('.an-nbq');
  sq.onclick = () => { anNbOpen = !anNbOpen; wrap.classList.toggle('open', anNbOpen); sq.setAttribute('aria-expanded', String(anNbOpen)); };
  let R = null, lastChat = 0, timer = 0;

  const idle = () => {
    delete sq.dataset.n;
    bar.innerHTML = anLogged() ? `<div class="row"><b>Nobar</b><select id="anNbP" aria-label="Jenis room"><option value="1">Publik</option><option value="0">Private</option></select><button type="button" class="btn" id="anNbC">Buat room nobar</button><a class="mini" href="#anime/room">Gabung room</a></div><small class="note">Publik: tampil di daftar room. Private: hanya yang tahu kodenya.</small>` : '<small class="note">Masuk (akun chat) untuk nobar bareng.</small>';
    const c = bar.querySelector('#anNbC');
    if (c) c.onclick = async () => {
      const x = await anCall('anime_room_buat', { p_ep: E.id, p_publik: bar.querySelector('#anNbP').value === '1' }, true);
      if (x.error) return anToast(anErrTxt(x));
      anRoomSet({ id: x.id, kode: x.kode, host: true }); run();
    };
  };

  const addChat = list => {
    const L = bar.querySelector('#anNbL'); if (!L) return;
    const stick = L.scrollHeight - L.scrollTop - L.clientHeight < 40;
    list.forEach(m => { lastChat = Math.max(lastChat, m.id); L.insertAdjacentHTML('beforeend', `<div class="an-rm"><span class="an-rn">${nameHtml(anUName(m), m.role)}</span>${anLvlTag(m)} <span>${esc(m.isi)}</span></div>`); });
    while (L.children.length > 150) L.firstChild.remove();
    if (list.length && stick) L.scrollTop = L.scrollHeight;
  };
  const paintHead = () => {
    const h = bar.querySelector('#anNbH'); if (!h || !R) return;
    const ms = anArr(R.members).filter(Boolean), inCall = typeof CALL !== 'undefined' && CALL.kode;
    sq.dataset.n = ms.length;
    const html = `<div class="an-nbt"><b>Nobar</b> <span class="an-tg">${R.publik ? 'Publik' : 'Private'}</span> · kode <b>${esc(R.kode)}</b> · ${ms.length} penonton</div>
      <small class="note">${anRoom.host ? 'Kamu host: putar, jeda, dan geser videomu mengatur semua penonton.' : 'Mengikuti host.'} ${esc(anBonusTxt(+R.bonus))}</small>
      <div class="an-nm">${ms.map(m => `<span>${esc(anUName(m))} ${anLvlTag(m)}${m.uid === R.host ? ' <em class="an-host">Host</em>' : ''}</span>`).join('')}</div>
      <div class="row"><button type="button" class="mini" data-a="voice">${anIcon('mic')} ${inCall ? 'Buka voice' : R.voice ? 'Gabung voice' : 'Mulai voice'}</button><button type="button" class="mini" data-a="copy">Salin kode</button>${anRoom.host ? `<button type="button" class="mini" data-a="vis">Jadikan ${R.publik ? 'Private' : 'Publik'}</button>` : ''}<button type="button" class="mini danger" data-a="exit">Keluar room</button></div>`;
    if (h._h === html) return; h._h = html; h.innerHTML = html;
  };
  const build = () => {
    bar.innerHTML = `<div id="anNbH"><small class="note">Menghubungkan…</small></div><div class="an-rc"><div class="an-rc-l" id="anNbL" aria-live="polite"></div><form class="an-cf" id="anNbF" autocomplete="off"><input id="anNbI" maxlength="300" placeholder="Chat room…" aria-label="Chat room"><button class="btn">Kirim</button></form></div>`;
    bar.querySelector('#anNbF').onsubmit = async e => {
      e.preventDefault(); const i = bar.querySelector('#anNbI'), t = i.value.trim(); if (!t || !anRoom) return;
      const x = await anCall('anime_room_chat_kirim', { p_room: anRoom.id, p_isi: t }, true);
      if (x.error) return anToast(anErrTxt(x));
      i.value = ''; kick();
    };
    bar.onclick = async e => {
      const b = e.target.closest('[data-a]'); if (!b || !anRoom) return; const a = b.dataset.a;
      if (a === 'copy') { try { await navigator.clipboard.writeText(anRoom.kode); anToast('Kode disalin'); } catch (er) { anToast(anRoom.kode); } }
      else if (a === 'exit') { await anRoomKeluar(); idle(); }
      else if (a === 'vis') { const x = await anCall('anime_room_atur', { p_room: anRoom.id, p_publik: !(R && R.publik) }, true); if (x.error) anToast(anErrTxt(x)); else kick(); }
      else if (a === 'voice') voice();
    };
  };
  const voice = async () => {
    if (typeof callStart !== 'function') return anToast('Voice chat belum tersedia di website ini.');
    if (CALL.kode) { callOpenUi(); return; }
    if (R && R.voice) { await callJoin(R.voice); return; }
    await callStart('room', { p_nama: 'Nobar ' + anRoom.kode, p_publik: false });
    if (!CALL.kode) return;
    const x = await anCall('anime_room_voice_set', { p_room: anRoom.id, p_kode: CALL.kode }, true);
    if (x.voice && x.voice !== CALL.kode) { await callEnd(); await callJoin(x.voice); }
    kick();
  };

  let busy = false, again = false, my = 0, tPlay = 0;
  const kick = () => { if (busy) { again = true; return; } clearTimeout(timer); tick(); };
  // Putar untuk penonton: kalau browser menolak (butuh sentuhan), coba bisu dulu, lalu beri tahu.
  const playSafe = () => {
    v.play().catch(() => {
      const warn = t => { if (Date.now() - tPlay > 15000) { tPlay = Date.now(); anToast(t); } };
      if (!v.muted) { v.muted = true; v.play().then(() => warn('Suara dimatikan oleh browser. Ketuk video untuk menyalakan suara.')).catch(() => warn('Ketuk video untuk ikut memutar nobar.')); }
      else warn('Ketuk video untuk ikut memutar nobar.');
    });
  };
  const tick = async () => {
    if (my !== anRoomLoop || !v.isConnected || !anRoom) return;
    busy = true;
    const host = anRoom.host, hadR = !!R, body = { p_room: anRoom.id, p_chat: lastChat };
    if (host) {
      // host: hanya kirim posisi kalau video sudah siap (reload halaman tidak mengembalikan posisi ke 0); ganti episode -> mulai dari 0
      if (R && R.episode_id !== E.id) { body.p_pos = 0; body.p_playing = false; body.p_ep = E.id; }
      else if (R && v.readyState >= 1) { body.p_pos = v.currentTime || 0; body.p_playing = !v.paused && !v.ended; body.p_ep = E.id; }
    }
    const s = await anCall('anime_room_sync', body, true);
    busy = false;
    if (my !== anRoomLoop || !v.isConnected) return;
    if (s.error) { if (s.error === 'koneksi') { timer = setTimeout(tick, 4000); return; } anRoomSet(null); idle(); anToast(anErrTxt(s)); return; }
    R = s.room; paintHead(); addChat(anArr(s.chat));
    if (!host) {
      if (R.episode_id !== E.id) { location.hash = '#anime/e/' + R.episode_id; return; }
      if (v.readyState >= 1) {
        if (Math.abs(v.currentTime - R.pos) > 2) { try { v.currentTime = R.pos + (R.playing ? 0.4 : 0); } catch (e) { /* abaikan */ } }
        if (R.playing && v.paused && !v.ended) playSafe();
        else if (!R.playing && !v.paused) v.pause();
      }
    }
    timer = setTimeout(tick, again ? 150 : !hadR ? 400 : 2000); again = false;
  };
  const run = () => { my = ++anRoomLoop; lastChat = 0; R = null; busy = false; again = false; build(); tick(); };
  // host: putar / jeda / geser langsung dikirim (tanpa menunggu 2 detik)
  ['play', 'pause', 'seeked'].forEach(ev => v.addEventListener(ev, () => { if (anRoom && anRoom.host && my === anRoomLoop && R) kick(); }));
  // host meninggalkan halaman pemutar (bukan pindah episode): jeda room supaya penonton tidak terus "berjalan"
  window.addEventListener('hashchange', () => {
    setTimeout(() => {
      if (v.isConnected || !anRoom || !anRoom.host || /^#anime\/e\//.test(location.hash)) return;
      anCall('anime_room_sync', { p_room: anRoom.id, p_pos: v.currentTime || 0, p_playing: false, p_ep: E.id }, true);
    }, 250);
  }, { once: true });
  if (anRoom && anLogged()) run(); else idle();
}

async function anRoomPage() {
  const back = '<a class="back" href="#anime">AnimeLynn</a>';
  if (!anLogged()) { app.innerHTML = `<div class="ani">${back}<section class="notice"><h2>Nobar</h2><p>Masuk dulu untuk nobar.</p><button type="button" class="btn" id="anNL">Masuk</button></section></div>`; $('#anNL').onclick = anLogin; return; }
  app.innerHTML = `<div class="ani">${back}<h1>Nobar</h1>
    ${anRoom ? `<section class="notice"><p>Kamu ada di room <b>${esc(anRoom.kode)}</b>.</p><div class="row"><button type="button" class="btn" id="anNBk">Kembali ke room</button><button type="button" class="btn ghost" id="anNKx">Keluar room</button></div></section>` : ''}
    <form class="an-search" id="anNF"><input id="anNI" placeholder="Kode room (publik atau private)" maxlength="6" autocomplete="off"><button class="btn">Gabung</button></form>
    <p class="note">Buat room dari halaman pemutar episode, pilih Publik (tampil di daftar bawah) atau Private (hanya lewat kode). Room punya chat dan voice. Nobar bareng Lover: level +42% lebih cepat.</p>
    <h2 class="an-h2">Room publik aktif</h2><div id="anNR"><p class="note">Memuat…</p></div></div>`;
  $('#anNF').onsubmit = e => { e.preventDefault(); const k = $('#anNI').value.trim(); if (k) anRoomJoin(k); };
  if ($('#anNBk')) $('#anNBk').onclick = () => anRoomJoin(anRoom.kode);
  if ($('#anNKx')) $('#anNKx').onclick = async () => { await anRoomKeluar(); anRoomPage(); };
  const r = await anCall('anime_room_list', {}, true); if (location.hash !== '#anime/room' || !$('#anNR')) return;
  const l = anArr(r.list);
  $('#anNR').innerHTML = r.error ? `<p class="note">${esc(anErrTxt(r))}</p>` : (l.length ? `<div class="an-ul">${l.map(x => `<div class="an-ur"><span class="an-ur-l"><span><b>${esc(x.anime_judul)}</b><small>${anEpL(x.season, x.nomor)} · host ${esc(x.host ? anUName(x.host) : '?')} · ${x.jml} penonton</small></span></span><button type="button" class="mini" data-k="${esc(x.kode)}">Gabung</button></div>`).join('')}</div>` : '<p class="note">Belum ada room publik aktif.</p>');
  $('#anNR').onclick = e => { const b = e.target.closest('[data-k]'); if (b) anRoomJoin(b.dataset.k); };
}
