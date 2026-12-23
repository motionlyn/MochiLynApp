/* GAMES (beta): menu, Ludo online, RPG Open-World, Catur (lihat catur.js).
   Memakai akun chat dari app.js (chat, rpc, tokenNow, refreshMe, nameHtml, avaHtml, loadPps, openChat).
   Data: data/ludo.json (papan) dan data/rpg-map.json (peta). SQL: games-setup.sql (hanya kode). */

const G_ERR = {
  sesi_habis: 'Sesi habis. Masuk lagi lewat akun chat.',
  room_tidak_ada: 'Room tidak ditemukan (kode salah atau room sudah bubar).',
  penuh: 'Room penuh.',
  sudah_mulai: 'Game di room itu sudah dimulai.',
  bukan_host: 'Hanya host yang bisa melakukan itu.',
  kurang_pemain: 'Minimal 2 pemain untuk mulai.',
  bukan_pemain: 'Kamu bukan pemain di room ini.',
  bukan_giliran: 'Bukan giliranmu.',
  sudah_lempar: 'Dadu sudah dilempar.',
  langkah_salah: 'Langkah tidak valid.',
  tidak_ada_room: 'Belum ada room publik yang menunggu pemain. Buat saja room publik sendiri.',
  pesan_tidak_valid: 'Pesan kosong atau lebih dari 150 karakter.',
  terlalu_cepat: 'Pelan-pelan, terlalu cepat.'
};
const gErr = r => G_ERR[r.error] || 'Gagal. Coba lagi.';
const gNet = e => /Could not find the function|PGRST202|404/.test(String(e && e.message || e))
  ? 'Games belum aktif. Jalankan games-setup.sql di Supabase.' : 'Koneksi bermasalah. Coba lagi.';
let gTimer = 0, gCleanup = null;
function gamesStop() {
  clearTimeout(gTimer); gTimer = 0;
  if (gCleanup) { const f = gCleanup; gCleanup = null; try { f(); } catch (e) {} }
}
const gRpc = (fn, body) => rpc(fn, Object.assign({ p_token: tokenNow() }, body || {}));

async function gameAuth(back) {
  if (isOwner()) return true;
  if (chat) {
    try { if (await refreshMe()) return true; }
    catch (e) { app.innerHTML = back + '<p class="note">Koneksi bermasalah. Muat ulang halaman.</p>'; return null; }
  }
  app.innerHTML = `${back}<section class="notice"><h2>Masuk dulu</h2><p>Game ini memakai akun chat: foto profil, nama, dan role-mu ikut tampil. Belum punya akun? Daftar gratis di Chat.</p><button type="button" class="btn" id="gLogin">Masuk / Daftar akun chat</button></section>`;
  $('#gLogin').onclick = () => { if (typeof loginGo === 'function') return loginGo('Masuk atau daftar dulu untuk bermain.'); $('#chatDlg').addEventListener('close', () => route(), { once: true }); openChat(); };
  return false;
}

async function viewGames(h) {
  document.title = 'Games';
  if (!useDb) { app.innerHTML = '<a class="back" href="#">Menu utama</a><section class="notice"><h2>Butuh Supabase</h2><p>Games memakai database. Isi dulu SUPABASE_URL dan SUPABASE_ANON_KEY di config.js.</p></section>'; return; }
  const m = h.match(/^#games(?:\/(ludo|rpg|catur)(?:\/([A-Za-z0-9]{3,8}))?)?$/);
  if (!m || !m[1]) {
    app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Games</h1><nav class="tiles">
      <a class="tile" href="#games/ludo"><span class="tile-key">A</span><span class="tile-name">Ludo Online</span><span class="tile-sub">Mabar pakai room privat / publik</span></a>
      <a class="tile" href="#games/rpg"><span class="tile-key">B</span><span class="tile-name">RPG Open-World</span><span class="tile-sub">Pixel RPG: mancing, mining, crafting, berburu, siang-malam</span></a>
      <a class="tile" href="#games/catur"><span class="tile-key">C</span><span class="tile-name">Catur</span><span class="tile-sub">Lawan bot (Easy sampai OP), berdua 1 HP, atau online pakai kode room</span></a></nav>`;
    return;
  }
  if (m[1] === 'catur') {   // catur.js: lobi dan lawan bot / 1 HP tanpa wajib login; room online wajib akun chat
    if (!m[2]) return caturLobby();
    if (/^tonton$/i.test(m[2])) return caturTonton();
    if (/^(bot|lokal)$/i.test(m[2])) return caturLokal(m[2].toLowerCase());
  }
  const back = m[1] === 'ludo' && m[2] ? '<a class="back" href="#games/ludo">Lobi Ludo</a>' : m[1] === 'catur' && m[2] ? '<a class="back" href="#games/catur">Lobi Catur</a>' : '<a class="back" href="#games">Games</a>';
  app.innerHTML = '<p class="note">Memuat…</p>';
  const ok = await gameAuth(back);
  if (location.hash !== h || !ok) return;
  if (m[1] === 'rpg') return rpgStart();
  if (m[1] === 'catur') return caturRoom(m[2].toUpperCase());
  if (m[2]) return ludoRoom(m[2].toUpperCase());
  ludoLobby();
}

/* =================== LUDO =================== */
let LUDO = null;
const ludoData = async () => LUDO || (LUDO = await (await fetch('data/ludo.json?v=25')).json());
const BOT_LV = {
  easy: ['Easy', 'Bot asal jalan, mudah dikalahkan.'],
  normal: ['Normal', 'Bot cukup pintar: memakan, mengejar rumah, memakai kotak aman.'],
  hard: ['Hard', 'Bot menghindari bahaya dan menyerang bidakmu.'],
  admin: ['Admin', 'Bot melihat semua bidak dan mengatur dadu. Hampir pasti menang. Khusus Admin ke atas.']
};
const luStaff = () => typeof myRank === 'function' && myRank() >= 3;
const dieHtml = (v, roll) => `<span class="lu-die${roll ? ' roll' : ''}" data-v="${v}">${'<i></i>'.repeat(9)}</span>`;
Object.assign(G_ERR, {
  level_tidak_valid: 'Level bot tidak valid.',
  bot_admin_khusus: 'Bot Admin khusus role Admin ke atas.'
});

function ludoLobby() {
  document.title = 'Ludo Online';
  const staff = luStaff();
  app.innerHTML = `<a class="back" href="#games">Games</a><h1>Ludo Online</h1>
    <section class="gcard lu-botcard"><h2>Lawan bot 🤖</h2>
      <div class="g-row"><label class="chk">Level <select id="gBotLv"><option value="easy">Easy</option><option value="normal" selected>Normal</option><option value="hard">Hard</option><option value="admin"${staff ? '' : ' disabled'}>Admin${staff ? '' : ' (khusus Admin ke atas)'}</option></select></label>
        <label class="chk">Jumlah bot <select id="gBotN"><option>1</option><option>2</option><option>3</option></select></label></div>
      <p class="hint" id="gBotHint"></p>
      <button type="button" class="btn" id="gBot">Main lawan bot</button></section>
    <section class="gcard"><h2>Buat room</h2>
      <div class="g-row"><label class="chk"><input type="radio" name="gpub" value="0" checked> Privat</label><label class="chk"><input type="radio" name="gpub" value="1"> Publik</label>
        <label class="chk">Maks pemain <select id="gMaks"><option>2</option><option>3</option><option selected>4</option></select></label></div>
      <button type="button" class="btn" id="gBuat">Buat room</button>
      <p class="hint">Di dalam room, host bisa menambah bot dengan tombol “+ Bot”.</p></section>
    <section class="gcard"><h2>Gabung pakai kode</h2>
      <form id="gKodeF" class="chat-send"><input id="gKode" maxlength="8" placeholder="Kode room teman" autocapitalize="characters" autocomplete="off"><button class="btn">Gabung</button></form></section>
    <section class="gcard"><h2>Room publik</h2><button type="button" class="btn" id="gAcak">Masuk room acak</button><div id="gPub" class="g-pub"></div></section>
    <p class="err" id="gErr" role="alert"></p>`;
  let stopped = false;
  const go = async (fn, body) => {
    $('#gErr').textContent = '';
    try {
      const r = await gRpc(fn, body);
      if (r.kode && (!r.error || r.error === 'sudah_di_room')) { location.hash = '#games/ludo/' + r.kode; return; }
      $('#gErr').textContent = gErr(r);
    } catch (e) { $('#gErr').textContent = gNet(e); }
  };
  const hint = () => { $('#gBotHint').textContent = BOT_LV[$('#gBotLv').value][1]; };
  $('#gBotLv').onchange = hint; hint();
  $('#gBot').onclick = () => go('ludo_vs_bot', { p_level: $('#gBotLv').value, p_jumlah: +$('#gBotN').value });
  $('#gBuat').onclick = () => go('ludo_buat', { p_publik: document.querySelector('input[name=gpub]:checked').value === '1', p_maks: +$('#gMaks').value });
  $('#gKodeF').onsubmit = e => { e.preventDefault(); const k = $('#gKode').value.trim(); if (k) go('ludo_gabung', { p_kode: k }); };
  $('#gAcak').onclick = () => go('ludo_acak');
  $('#gPub').onclick = e => { const b = e.target.closest('button[data-k]'); if (b) go('ludo_gabung', { p_kode: b.dataset.k }); };
  const loop = async () => {
    if (stopped) return;
    try {
      const r = await gRpc('ludo_publik');
      if (stopped) return;
      const list = r.room || [];
      $('#gPub').innerHTML = list.length ? list.map(x => `<div class="g-pubrow"><span><b>${esc(x.kode)}</b> · host ${esc(x.host)} · ${x.jumlah}/${x.maks}</span><button type="button" class="mini" data-k="${esc(x.kode)}">Gabung</button></div>`).join('') : '<p class="note">Belum ada room publik yang menunggu.</p>';
    } catch (e) { if (!stopped) $('#gPub').innerHTML = `<p class="err">${esc(gNet(e))}</p>`; }
    if (!stopped) gTimer = setTimeout(loop, 3000);
  };
  gCleanup = () => { stopped = true; };
  loop();
}

async function ludoRoom(kode) {
  document.title = 'Ludo ' + kode;
  let B;
  try { B = await ludoData(); } catch (e) { app.innerHTML = '<a class="back" href="#games/ludo">Lobi Ludo</a><p class="note">Gagal memuat data/ludo.json.</p>'; return; }
  if (!location.hash.toUpperCase().endsWith('/' + kode)) return;
  let ver = -1, S = null, busy = false, stopped = false, passVer = 0, botLv = 'normal', lastDieVer = -1, confVer = -1;
  const lastP = {}, animating = new Set(), finalPos = {};
  const cell = 100 / B.ukuran;
  const pct = v => (v * cell).toFixed(3) + '%';
  let html = '';
  B.yardbox.forEach((b, s) => {
    html += `<div class="lu-yard" data-s="${s}" style="--pc:${B.warna[s].c};left:${pct(b[0])};top:${pct(b[1])};width:${pct(6)};height:${pct(6)}"></div>`;
    B.yard[s].forEach(c => { html += `<div class="lu-slot" style="--pc:${B.warna[s].c};left:${pct(c[0])};top:${pct(c[1])}"></div>`; });
  });
  B.track.forEach((c, i) => {
    const si = B.start.indexOf(i);
    html += `<div class="lu-c${si >= 0 ? ' st' : ''}" style="left:${pct(c[0])};top:${pct(c[1])};${si >= 0 ? `--pc:${B.warna[si].c};background:${B.warna[si].c}` : ''}">${si < 0 && B.safe.includes(i) ? '★' : ''}</div>`;
  });
  B.home.forEach((hc, s) => hc.slice(0, 5).forEach(c => { html += `<div class="lu-c hm" style="left:${pct(c[0])};top:${pct(c[1])};background:${B.warna[s].c}"></div>`; }));
  html += `<div class="lu-mid" style="left:${pct(6)};top:${pct(6)};width:${pct(3)};height:${pct(3)}"></div>`;
  for (let s = 0; s < 4; s++) for (let t = 0; t < 4; t++) html += `<button type="button" class="lu-t" data-s="${s}" data-t="${t}" style="--pc:${B.warna[s].c}" hidden aria-label="Bidak ${B.warna[s].n} ${t + 1}"></button>`;

  app.innerHTML = `<a class="back" href="#games/ludo">Lobi Ludo</a>
    <div class="lu-top"><h1>Ludo <span class="lu-kode">${esc(kode)}</span></h1><span id="luVis" class="lu-vis"></span><button type="button" class="mini" id="luCopy">Salin kode</button><button type="button" class="mini danger" id="luOut">Keluar</button></div>
    <div id="luBanner" class="lu-banner" hidden></div>
    <div id="luPlayers" class="lu-players"></div><div id="luInfo" class="lu-info"></div>
    <div class="lu-board" id="luBoard">${html}</div>
    <div class="lu-ctrl" id="luCtrl"></div><p class="err" id="luErr" role="alert"></p>`;
  const err = t => { const e = $('#luErr'); if (e) e.textContent = t || ''; };

  const posOf = (sd, p, i) => p < 0 ? B.yard[sd][i] : p <= 50 ? B.track[(B.start[sd] + p) % 52] : B.home[sd][p - 51];
  const active = st => st.seats.filter(x => !st.out.includes(x)).sort((a, b) => a - b);
  const nextSeat = (st, from) => { const a = active(st); return a.find(x => x > from) ?? a[0]; };
  const movable = (st, sd, d) => st.pos[sd].map((p, i) => (p === -1 ? d === 6 : p + d <= 56) ? i : -1).filter(i => i >= 0);
  function apply(st, sd, ti, d) {
    const pos = st.pos.map(a => a.slice());
    const np = pos[sd][ti] === -1 ? 0 : pos[sd][ti] + d;
    pos[sd][ti] = np;
    let cap = null;
    if (np <= 50) {
      const abs = (B.start[sd] + np) % 52;
      if (!B.safe.includes(abs)) for (const o of st.seats) {
        if (o === sd || st.out.includes(o)) continue;
        pos[o].forEach((p, i) => { if (p >= 0 && p <= 50 && (B.start[o] + p) % 52 === abs) { pos[o][i] = -1; cap = o; } });
      }
    }
    const extra = d === 6 || cap !== null || np === 56;
    const log = `${B.warna[sd].n} jalan ${d}` + (cap !== null ? `, memakan ${B.warna[cap].n}!` : np === 56 ? ', satu bidak sampai!' : d === 6 ? ' (lempar lagi)' : '');
    return { pos, g: extra ? sd : nextSeat(st, sd), log };
  }

  async function send(ns) {
    busy = true; err('');
    try {
      const r = await gRpc('ludo_kirim', { p_kode: kode, p_state: ns, p_ver: ver });
      if (r.error && r.error !== 'versi_beda') err(gErr(r));
    } catch (e) { err(gNet(e)); }
    busy = false; poll(true);
  }

  /* ---------- efek visual ---------- */
  function boom(c, cls) {
    const b = $('#luBoard'); if (!b) return;
    const e = document.createElement('div');
    e.className = 'lu-boom ' + (cls || ''); e.style.left = pct(c[0]); e.style.top = pct(c[1]);
    b.appendChild(e); setTimeout(() => e.remove(), 900);
  }
  function confetti() {
    const wrap = document.createElement('div'); wrap.className = 'lu-conf'; wrap.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 70; i++) {
      const s = document.createElement('span');
      s.style.cssText = `left:${Math.random() * 100}%;background:${B.warna[i % 4].c};animation-delay:${(Math.random() * 0.9).toFixed(2)}s;animation-duration:${(2.4 + Math.random() * 1.8).toFixed(2)}s;--dx:${(Math.random() * 160 - 80).toFixed(0)}px;--rot:${(360 + Math.random() * 540).toFixed(0)}deg`;
      wrap.appendChild(s);
    }
    document.body.appendChild(wrap); setTimeout(() => wrap.remove(), 5000);
  }
  function setPos(el, c, off) { el.style.left = pct(c[0]); el.style.top = pct(c[1]); el.style.transform = `translate(${off}px,${off}px)`; }
  // bidak melompat petak demi petak
  function stepAnim(el, key, cells) {
    animating.add(key); let k = 0;
    const step = () => {
      if (stopped) { animating.delete(key); return; }
      const c = cells[k++];
      el.style.transitionDuration = '.14s';
      el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
      el.style.left = pct(c[0]); el.style.top = pct(c[1]); el.style.transform = 'translate(0px,0px)';
      if (k < cells.length) setTimeout(step, 150);
      else setTimeout(() => {
        animating.delete(key); el.style.transitionDuration = ''; el.classList.remove('hop');
        const f = finalPos[key]; if (f) setPos(el, f.c, f.off);
      }, 180);
    };
    step();
  }

  function draw() {
    const pl = S.pemain, st = S.state;
    const mine = pl.find(p => p.id === S.aku), mySeat = mine ? mine.seat : -1;
    const bySeat = {}; pl.forEach(p => { bySeat[p.seat] = p; });
    const host = S.host, isHost = host === S.aku;
    $('#luVis').textContent = S.publik ? 'Publik' : 'Privat';
    const ban = $('#luBanner');
    if (S.admin_bot) { ban.hidden = false; ban.innerHTML = '🛡️ <b>Bot Admin aktif di room ini.</b> Dadu diatur bot dan bot melihat semua bidak, jadi hampir pasti menang. Untuk seru-seruan / uji coba.'; }
    else ban.hidden = true;
    const showSeats = st ? st.seats : pl.map(p => p.seat);
    $('#luPlayers').innerHTML = showSeats.map(sd => {
      const p = bySeat[sd], out = st && st.out.includes(sd);
      const now = st && S.status === 'main' && st.g === sd;
      const del = p && p.bot && isHost && S.status !== 'main' ? `<button type="button" class="mini" data-botdel="${sd}" aria-label="Hapus bot">✕</button>` : '';
      let who;
      if (!p) who = '<span><em>(keluar)</em></span>';
      else if (p.bot) who = `<span class="ava bot" aria-hidden="true">🤖</span><span><b>${esc(p.nama)}</b> <em class="lu-bot lv-${esc(p.bot)}">${esc(BOT_LV[p.bot][0])}</em></span>${del}`;
      else who = avaHtml(p.id, p.nama) + `<span>${nameHtml(p.nama, p.role)}${p.id === host ? ' <b class="lu-host">Host</b>' : ''}${p.id === S.aku ? ' <em>(kamu)</em>' : ''}${out ? ' <em>(keluar)</em>' : ''}</span>`;
      return `<div class="lu-pl${now ? ' now' : ''}${!p || out ? ' gone' : ''}" style="--pc:${B.warna[sd].c}"><i class="lu-dot" style="background:${B.warna[sd].c}"></i>${who}</div>`;
    }).join('');
    loadPps(pl.filter(p => !p.bot).map(p => ({ uid: p.id, pv: p.pv })));

    // papan: sorot yard & papan milik pemain yang sedang giliran
    const board = $('#luBoard');
    board.classList.toggle('turn', !!(st && S.status === 'main'));
    if (st && S.status === 'main') board.style.setProperty('--turn', B.warna[st.g].c);
    document.querySelectorAll('.lu-yard').forEach(y => y.classList.toggle('now', !!(st && S.status === 'main' && st.g === +y.dataset.s)));

    // bidak
    const view = st || { seats: pl.map(p => p.seat), out: [], pos: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]), g: -1, dadu: null };
    const myTurn = S.status === 'main' && st && st.g === mySeat && !st.out.includes(mySeat);
    const can = myTurn && st.dadu ? movable(st, mySeat, st.dadu) : [];
    const groups = {};
    const shown = new Set();
    for (const sd of view.seats) {
      if (view.out.includes(sd)) continue;
      view.pos[sd].forEach((p, i) => { const c = posOf(sd, p, i); (groups[c[0] + ',' + c[1]] = groups[c[0] + ',' + c[1]] || []).push([sd, i, c]); });
    }
    for (const g of Object.values(groups)) g.forEach(([sd, i, c], j) => {
      const el = document.querySelector(`.lu-t[data-s="${sd}"][data-t="${i}"]`); if (!el) return;
      shown.add(el);
      const key = sd + '-' + i, p = view.pos[sd][i], prev = lastP[key];
      const off = (j - (g.length - 1) / 2) * 5;
      lastP[key] = p; finalPos[key] = { c, off };
      el.classList.toggle('can', sd === mySeat && can.includes(i));
      el.classList.toggle('done', p === 56);
      if (animating.has(key)) return;
      if (prev !== undefined && prev !== p && !el.hidden) {
        if (p > prev && p - prev <= 6) {
          const cells = []; for (let q = prev + 1; q <= p; q++) cells.push(posOf(sd, q, i));
          stepAnim(el, key, cells);
          if (p === 56) setTimeout(() => boom(c, 'gold'), cells.length * 150);
          return;
        }
        if (p === -1 && prev >= 0 && prev <= 50) {   // dimakan: balik ke kandang
          boom(posOf(sd, prev, i), 'hit');
          el.classList.add('back'); setTimeout(() => el.classList.remove('back'), 700);
        }
      }
      el.hidden = false; setPos(el, c, off);
    });
    document.querySelectorAll('.lu-t').forEach(el => { if (!shown.has(el)) el.hidden = true; });

    // info + kontrol
    const info = $('#luInfo'), ctrl = $('#luCtrl');
    ctrl.innerHTML = '';
    const botAdd = isHost && S.status !== 'main' && pl.length < S.maks
      ? `<div class="lu-botadd"><select id="luBotLv" aria-label="Level bot">${Object.keys(BOT_LV).map(k => `<option value="${k}"${k === botLv ? ' selected' : ''}${k === 'admin' && !luStaff() ? ' disabled' : ''}>${BOT_LV[k][0]}</option>`).join('')}</select><button type="button" class="mini" id="luBotAdd">+ Bot</button></div>` : '';
    if (S.status === 'tunggu') {
      info.innerHTML = `Menunggu pemain (${pl.length}/${S.maks}). Bagikan kode <b class="lu-kode">${esc(kode)}</b> ke temanmu atau tambah bot.`;
      ctrl.innerHTML = (isHost ? `<button type="button" class="btn" id="luMulai"${pl.length < 2 ? ' disabled' : ''}>Mulai game</button>` + botAdd : '<p class="note">Menunggu host memulai…</p>');
    } else if (S.status === 'selesai') {
      const w = bySeat[st.menang];
      info.innerHTML = `🏆 <b>${w ? esc(w.nama) : B.warna[st.menang].n}</b> (${B.warna[st.menang].n}) menang!`;
      ctrl.innerHTML = isHost ? '<button type="button" class="btn" id="luMulai">Main lagi</button>' + botAdd : '<p class="note">Menunggu host memulai ronde baru…</p>';
      if (confVer !== S.ver) { confVer = S.ver; confetti(); }
    } else {
      const gp = bySeat[st.g];
      const botTurn = gp && gp.bot;
      info.innerHTML = `Giliran: <b style="color:${B.warna[st.g].c}">${B.warna[st.g].n}</b>${gp ? ' (' + esc(gp.nama) + ')' : ''}${botTurn ? ' <span class="lu-think"><i></i><i></i><i></i></span>' : ''}${st.log ? ' · ' + esc(st.log) : ''}`;
      const roll = st.dadu && lastDieVer !== S.ver;
      if (st.dadu) lastDieVer = S.ver;
      const face = st.dadu ? dieHtml(st.dadu, roll) : '';
      if (myTurn && !st.dadu) ctrl.innerHTML = '<button type="button" class="btn lu-rollbtn" id="luRoll">🎲 Lempar dadu</button>';
      else if (myTurn && st.dadu) ctrl.innerHTML = face + (can.length ? '<span>Pilih bidak yang jalan.</span>' : '<span>Tidak ada langkah…</span>');
      else ctrl.innerHTML = face + `<span class="note">${botTurn ? 'Bot sedang jalan…' : 'Menunggu giliran pemain lain…'}</span>`;
      if (myTurn && st.dadu && !can.length && !busy && passVer !== S.ver) {
        passVer = S.ver;
        const d = st.dadu;
        setTimeout(() => { if (!stopped && S && S.ver === passVer) send({ pos: st.pos, g: d === 6 ? mySeat : nextSeat(st, mySeat), log: `${B.warna[mySeat].n} dapat ${d}, tidak ada langkah` }); }, 1100);
      }
    }
    const mb = $('#luMulai'); if (mb) mb.onclick = async () => { err(''); try { const r = await gRpc('ludo_mulai', { p_kode: kode }); if (r.error) err(gErr(r)); } catch (e) { err(gNet(e)); } poll(true); };
    const rb = $('#luRoll'); if (rb) rb.onclick = async () => { rb.disabled = true; err(''); try { const r = await gRpc('ludo_dadu', { p_kode: kode }); if (r.error) err(gErr(r)); } catch (e) { err(gNet(e)); } poll(true); };
    const ba = $('#luBotAdd'); if (ba) ba.onclick = async () => {
      botLv = $('#luBotLv').value; err('');
      try { const r = await gRpc('ludo_bot_tambah', { p_kode: kode, p_level: botLv }); if (r.error) err(gErr(r)); } catch (e) { err(gNet(e)); }
      poll(true);
    };
    const bl = $('#luBotLv'); if (bl) bl.onchange = () => { botLv = bl.value; };
  }

  $('#luBoard').onclick = e => {
    const b = e.target.closest('.lu-t.can');
    if (!b || busy || !S || !S.state) return;
    send(apply(S.state, +b.dataset.s, +b.dataset.t, S.state.dadu));
  };
  $('#luPlayers').onclick = async e => {
    const b = e.target.closest('button[data-botdel]'); if (!b) return;
    err('');
    try { const r = await gRpc('ludo_bot_hapus', { p_kode: kode, p_seat: +b.dataset.botdel }); if (r.error) err(gErr(r)); } catch (x) { err(gNet(x)); }
    poll(true);
  };
  $('#luCopy').onclick = async () => { try { await navigator.clipboard.writeText(kode); $('#luCopy').textContent = 'Tersalin!'; setTimeout(() => { const c = $('#luCopy'); if (c) c.textContent = 'Salin kode'; }, 1500); } catch (e) { prompt('Kode room:', kode); } };
  $('#luOut').onclick = async () => {
    if (S && S.status === 'main' && !(await konfirm('Keluar dari game yang sedang berjalan?'))) return;
    stopped = true; clearTimeout(gTimer);
    try { await gRpc('ludo_keluar', { p_kode: kode }); } catch (e) {}
    location.hash = '#games/ludo';
  };

  async function poll(force) {
    if (stopped) return;
    clearTimeout(gTimer);
    try {
      let r = await gRpc('ludo_status', { p_kode: kode, p_ver: force ? -1 : ver });
      if (stopped) return;
      if (r.error === 'bukan_pemain') { // buka lewat link/kode: coba gabung otomatis
        const j = await gRpc('ludo_gabung', { p_kode: kode });
        if (j.error === 'sudah_di_room' && j.kode) { location.hash = '#games/ludo/' + j.kode; return; }
        if (j.error) { stopped = true; app.innerHTML = `<a class="back" href="#games/ludo">Lobi Ludo</a><section class="notice"><h2>Tidak bisa masuk</h2><p>${esc(gErr(j))}</p></section>`; return; }
        r = await gRpc('ludo_status', { p_kode: kode, p_ver: -1 });
      }
      if (r.error) {
        stopped = true;
        app.innerHTML = `<a class="back" href="#games/ludo">Lobi Ludo</a><section class="notice"><h2>Room tidak tersedia</h2><p>${esc(gErr(r))}</p></section>`; return;
      }
      if (!r.sama) { S = r; ver = r.ver; draw(); }
    } catch (e) { err(gNet(e)); }
    if (!stopped) gTimer = setTimeout(poll, 1000);
  }
  gCleanup = () => { stopped = true; };
  poll(true);
}
/* RPG Open-World: lihat rpg.js */
