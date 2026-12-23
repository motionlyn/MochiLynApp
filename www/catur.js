/* CATUR (beta): lawan bot (Easy / Normal / Hard / OP), main berdua di 1 HP, dan online berdua pakai kode room.
   Menempel di games.js (route #games/catur, #games/catur/bot, #games/catur/lokal, #games/catur/KODE).
   Mesin: catur-engine.js (global Catur). Bot berpikir di Web Worker. SQL: catur-setup.sql (hanya kode). Buku pembuka: data/catur-buku.json. */

Object.assign(G_ERR, {
  tidak_main: 'Game belum berjalan.',
  lawan_masih_aktif: 'Lawanmu masih aktif.',
  versi_beda: 'Papan baru saja berubah, coba lagi.'
});
const CT_GL = ['', '♟', '♞', '♝', '♜', '♛', '♚'];
const ctGlyph = p => CT_GL[p & 7] + '\uFE0E';
const CT_LV = {
  easy: ['Easy', 'Sangat lengah: sering salah langkah dan tidak melihat ancaman. Cocok buat belajar.'],
  normal: ['Normal', 'Seimbang: cukup pintar, tapi kadang masih lengah.'],
  hard: ['Hard', '90% tidak lengah: hampir selalu memilih langkah terbaik, sekitar 1 dari 10 langkah masih lengah.'],
  op: ['OP', '100% tidak lengah. Berpikir paling dalam (sampai ±3,5 detik per langkah), memakai buku pembuka dan data semua gameplay catur di website ini.']
};
let CT_OPT = { level: 'normal', warna: 'putih' };
try { const s = JSON.parse(localStorage.getItem('ct_opt') || 'null'); if (s && CT_LV[s.level]) CT_OPT = { level: s.level, warna: ['putih', 'hitam', 'acak'].includes(s.warna) ? s.warna : 'putih', lw: CT_LV[s.lw] ? s.lw : 'normal', lb: CT_LV[s.lb] ? s.lb : 'normal', speed: +s.speed || 1000 }; } catch (e) {}
const ctSave = () => { try { localStorage.setItem('ct_opt', JSON.stringify(CT_OPT)); } catch (e) {} };
const ctLogged = () => (typeof isOwner === 'function' && isOwner()) || !!(typeof chat !== 'undefined' && chat);
const ctSleep = ms => new Promise(r => setTimeout(r, ms));
const ctHasilTeks = (h, sebab) => (h === '1-0' ? 'Putih menang' : h === '0-1' ? 'Hitam menang' : 'Remis') + (sebab ? ' (' + sebab + ')' : '');
const ctWarna = c => (c ? 'Hitam' : 'Putih');

/* ---------- buku pembuka + bot (Web Worker, cadangan: di halaman) ---------- */
let ctBookP = null;
function ctBookLoad() {
  if (!ctBookP) ctBookP = fetch('data/catur-buku.json?v=1').then(r => r.json()).then(j => Catur.loadBook(j)).catch(() => 0);
  return ctBookP;
}
let ctWorker = null, ctDead = false, ctReq = 0;
const ctPend = new Map();
function ctAiStart() {
  if (ctWorker || ctDead) return;
  try {
    ctWorker = new Worker('catur-engine.js?v=1');
    ctWorker.onmessage = e => { const f = ctPend.get(e.data.id); if (f) { ctPend.delete(e.data.id); f(e.data); } };
    ctWorker.onerror = () => { ctDead = true; ctWorker = null; const all = [...ctPend.values()]; ctPend.clear(); all.forEach(f => f({ error: 'worker' })); };
  } catch (e) { ctDead = true; ctWorker = null; }
}
function ctAiStop() { if (ctWorker) { try { ctWorker.terminate(); } catch (e) {} ctWorker = null; } ctPend.clear(); }
function ctThink(req) {
  const sync = () => new Promise(res => setTimeout(() => {
    try { res(Catur.think(Object.assign({}, req, { time: Math.min(req.time || 1200, 1200) }))); } catch (e) { res({ error: String(e) }); }
  }, 30));
  return new Promise(res => {
    req.id = ++ctReq; ctAiStart();
    if (!ctWorker) return sync().then(res);
    ctPend.set(req.id, r => (r && r.error ? sync().then(res) : res(r)));
    try { ctWorker.postMessage(req); } catch (e) { ctPend.delete(req.id); sync().then(res); }
  });
}
// buku pembuka + data gameplay (hanya OP) untuk posisi sekarang
async function ctHint(pos, lv, moves) {
  const h = { book: [], bonus: {} };
  if (lv === 'easy') return h;
  await ctBookLoad();
  if (moves.length <= 24) h.book = Catur.bookMoves(pos);
  if (lv === 'op' && ctLogged()) {
    try {
      const r = await Promise.race([gRpc('catur_buku', { p_kunci: pos.key() }), ctSleep(1500).then(() => null)]);
      for (const g of (r && r.gerak) || []) {
        const n = g.w + g.d + g.l; if (n < 3) continue;
        h.bonus[g.uci] = Math.round(((g.w + g.d / 2) / n - 0.5) * 80 * Math.min(1, n / 10));
      }
    } catch (e) { /* data belum ada: bot jalan tanpa data */ }
  }
  return h;
}
// [[kunci_posisi, uci], ...] untuk data gameplay (100 langkah pertama)
function ctRekam(moves) {
  const p = new Catur.Pos(), out = [];
  for (const u of moves.slice(0, 100)) { const m = p.parse(u); if (!m) break; out.push([p.key(), u]); p.make(m); }
  return out;
}

/* ---------- papan (dipakai semua mode) ---------- */
function ctBoard(host, H) {
  let sel = -1, tg = [];
  host.innerHTML = '<div class="ct-board"></div><div class="ct-promo" hidden></div>';
  const bd = host.firstChild, pr = host.lastChild;
  function render() {
    const pos = H.pos(), flip = H.flip(), last = H.last(), b = pos.b;
    const chk = pos.inCheck() ? pos.ksq[pos.turn] : -1, lf = last ? last & 127 : -1, lt = last ? (last >> 7) & 127 : -1;
    const tset = new Set(tg.map(m => (m >> 7) & 127));
    let h = '';
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const rank = flip ? r : 7 - r, file = flip ? 7 - f : f, sq = rank * 16 + file, p = b[sq];
      let c = 'ct-sq ' + (((rank + file) & 1) ? 'l' : 'd');
      if (sq === sel) c += ' sel';
      if (sq === lf || sq === lt) c += ' lm';
      if (sq === chk) c += ' chk';
      if (tset.has(sq)) c += (p || ((b[sel] & 7) === 1 && (sq & 7) !== (sel & 7))) ? ' cap' : ' tgt';
      h += `<button type="button" class="${c}" data-s="${sq}" aria-label="${Catur.sqName(sq)}">${p ? `<span class="ct-p ${p < 8 ? 'w' : 'b'}">${ctGlyph(p)}</span>` : ''}${f === 0 ? `<em class="ct-rk">${rank + 1}</em>` : ''}${r === 7 ? `<em class="ct-fl">${'abcdefgh'[file]}</em>` : ''}</button>`;
    }
    bd.innerHTML = h;
  }
  function clear() { sel = -1; tg = []; pr.hidden = true; pr.innerHTML = ''; render(); }
  bd.onclick = e => {
    const s = e.target.closest('.ct-sq'); if (!s || !H.can()) return;
    const sq = +s.dataset.s, pos = H.pos(), p = pos.b[sq], mine = H.color();
    if (sel >= 0) {
      const mvs = tg.filter(m => ((m >> 7) & 127) === sq);
      if (mvs.length === 1) { sel = -1; tg = []; render(); H.move(mvs[0]); return; }
      if (mvs.length > 1) {
        const col = pos.turn;
        pr.hidden = false;
        pr.innerHTML = '<span>Promosi jadi:</span>' + mvs.sort((a, c) => ((c >> 14) & 7) - ((a >> 14) & 7)).map(m => `<button type="button" class="ct-pb" data-m="${m}"><span class="ct-p ${col ? 'b' : 'w'}">${CT_GL[(m >> 14) & 7]}\uFE0E</span></button>`).join('');
        return;
      }
    }
    if (p && (p >> 3) === pos.turn && (mine < 0 || mine === pos.turn) && sq !== sel) {
      sel = sq; tg = pos.legal().filter(m => (m & 127) === sq); pr.hidden = true; render();
    } else clear();
  };
  pr.onclick = e => { const b = e.target.closest('.ct-pb'); if (!b) return; sel = -1; tg = []; pr.hidden = true; pr.innerHTML = ''; render(); H.move(+b.dataset.m); };
  return { render, clear };
}
const ctMovesHtml = sans => sans.map((s, i) => (i % 2 === 0 ? `<b>${i / 2 + 1}.</b> ` : '') + esc(s)).join(' ') || '<span class="note">Belum ada langkah.</span>';
const ctMovesDraw = sans => { const el = $('#ctMoves'); if (el) { el.innerHTML = ctMovesHtml(sans); el.scrollTop = el.scrollHeight; } };
const ctRow = (c, now, inner) => `<div class="lu-pl${now ? ' now' : ''}" style="--pc:${c ? '#444' : '#bbb'}"><i class="lu-dot" style="background:${c ? '#1b0f17' : '#fff'}"></i>${inner}</div>`;

/* =================== LOBI =================== */
function caturLobby() {
  document.title = 'Catur';
  const logged = ctLogged();
  app.innerHTML = `<a class="back" href="#games">Games</a><h1>Catur</h1>
    <section class="gcard lu-botcard"><h2>Lawan bot 🤖</h2>
      <div class="g-row"><label class="chk">Level <select id="ctLv">${Object.keys(CT_LV).map(k => `<option value="${k}"${k === CT_OPT.level ? ' selected' : ''}>${CT_LV[k][0]}</option>`).join('')}</select></label>
        <label class="chk">Warna kamu <select id="ctWr"><option value="putih">Putih</option><option value="hitam">Hitam</option><option value="acak">Acak</option></select></label></div>
      <p class="hint" id="ctHint"></p>
      <button type="button" class="btn" id="ctBot">Main lawan bot</button></section>
    <section class="gcard"><h2>Bot lawan bot 🍿</h2><p class="hint">Tonton dua bot saling main. Pilih level masing-masing.</p>
      <div class="g-row"><label class="chk">Putih <select id="ctLw">${Object.keys(CT_LV).map(k => `<option value="${k}"${k === (CT_OPT.lw || 'normal') ? ' selected' : ''}>${CT_LV[k][0]}</option>`).join('')}</select></label>
        <label class="chk">Hitam <select id="ctLb">${Object.keys(CT_LV).map(k => `<option value="${k}"${k === (CT_OPT.lb || 'normal') ? ' selected' : ''}>${CT_LV[k][0]}</option>`).join('')}</select></label></div>
      <button type="button" class="btn" id="ctTonton">Tonton</button></section>
    <section class="gcard"><h2>Berdua di 1 HP</h2><p class="hint">Gantian jalan di layar yang sama.</p>
      <button type="button" class="btn" id="ctLokal">Main berdua (1 HP)</button></section>
    <section class="gcard"><h2>Main online sama teman</h2>
      ${logged ? `<div class="g-row"><label class="chk">Warna kamu <select id="ctOw"><option value="acak">Acak</option><option value="putih">Putih</option><option value="hitam">Hitam</option></select></label></div>
        <button type="button" class="btn" id="ctBuat">Buat room</button>
        <p class="hint">Setelah room jadi, kirim kodenya ke temanmu. Game mulai begitu temanmu masuk.</p>
        <form id="ctKodeF" class="chat-send"><input id="ctKode" maxlength="8" placeholder="Kode room teman" autocapitalize="characters" autocomplete="off"><button class="btn">Gabung</button></form>`
      : `<p class="hint">Main online memakai akun chat (foto profil, nama, dan role ikut tampil).</p><button type="button" class="btn" id="ctLogin">Masuk / Daftar akun chat</button>`}
    </section>
    <p class="err" id="ctErr" role="alert"></p>`;
  $('#ctWr').value = CT_OPT.warna;
  const hint = () => { $('#ctHint').textContent = CT_LV[$('#ctLv').value][1]; };
  $('#ctLv').onchange = () => { CT_OPT.level = $('#ctLv').value; ctSave(); hint(); }; hint();
  $('#ctWr').onchange = () => { CT_OPT.warna = $('#ctWr').value; ctSave(); };
  $('#ctBot').onclick = () => { CT_OPT.level = $('#ctLv').value; CT_OPT.warna = $('#ctWr').value; ctSave(); location.hash = '#games/catur/bot'; };
  $('#ctLokal').onclick = () => { location.hash = '#games/catur/lokal'; };
  $('#ctTonton').onclick = () => { CT_OPT.lw = $('#ctLw').value; CT_OPT.lb = $('#ctLb').value; ctSave(); location.hash = '#games/catur/tonton'; };
  if (!logged) { $('#ctLogin').onclick = () => { if (typeof loginGo === 'function') return loginGo('Masuk atau daftar dulu untuk main online.'); $('#chatDlg').addEventListener('close', () => route(), { once: true }); openChat(); }; return; }
  const go = async (fn, body) => {
    $('#ctErr').textContent = '';
    try {
      const r = await gRpc(fn, body);
      if (r.kode && (!r.error || r.error === 'sudah_di_room')) { location.hash = '#games/catur/' + r.kode; return; }
      $('#ctErr').textContent = gErr(r);
    } catch (e) { $('#ctErr').textContent = gNet(e); }
  };
  $('#ctBuat').onclick = () => go('catur_buat', { p_warna: $('#ctOw').value });
  $('#ctKodeF').onsubmit = e => { e.preventDefault(); const k = $('#ctKode').value.trim(); if (k) go('catur_gabung', { p_kode: k }); };
}

/* =================== LAWAN BOT / 1 HP =================== */
async function caturLokal(kind) {
  const bot = kind === 'bot', O = CT_OPT;
  document.title = bot ? 'Catur lawan bot' : 'Catur berdua';
  await ctBookLoad();
  if (!/^#games\/catur\/(bot|lokal)$/i.test(location.hash)) return;
  let stopped = false, gen = 0, thinking = false;
  let me = bot ? (O.warna === 'hitam' ? 1 : O.warna === 'putih' ? 0 : (Math.random() < 0.5 ? 0 : 1)) : -1;
  let moves = [], sans = [], pos = new Catur.Pos(), last = 0, over = null, flipMan = null;
  const flip = () => (flipMan !== null ? flipMan : me === 1);
  app.innerHTML = `<a class="back" href="#games/catur">Lobi Catur</a>
    <div class="lu-top"><h1>Catur</h1><span class="lu-vis">${bot ? 'Lawan bot' : 'Berdua di 1 HP'}</span></div>
    <div id="ctPlayers" class="lu-players"></div><div id="ctInfo" class="lu-info"></div>
    <div id="ctBoardHost"></div><div class="ct-moves" id="ctMoves"></div>
    <div class="lu-ctrl" id="ctCtrl">
      ${bot ? `<label class="chk">Level <select id="ctLv">${Object.keys(CT_LV).map(k => `<option value="${k}"${k === O.level ? ' selected' : ''}>${CT_LV[k][0]}</option>`).join('')}</select></label>` : ''}
      <button type="button" class="mini" id="ctFlip">Putar papan</button>
      <button type="button" class="mini" id="ctUndo">Undo</button>
      ${bot ? '<button type="button" class="mini danger" id="ctRes">Menyerah</button>' : '<button type="button" class="mini" id="ctDraw">Remis</button>'}
      <button type="button" class="btn" id="ctNew">Game baru</button></div>
    <p class="hint" id="ctLvHint"></p>`;
  const board = ctBoard($('#ctBoardHost'), {
    pos: () => pos, last: () => last, flip, color: () => me,
    can: () => !over && !thinking && (!bot || pos.turn === me), move: m => { doMove(m); afterMove(); }
  });
  function doMove(m) { sans.push(pos.san(m)); moves.push(pos.uci(m)); pos.make(m); last = m; }
  function replay() { pos = new Catur.Pos(); last = 0; for (const u of moves) { const m = pos.parse(u); if (!m) break; pos.make(m); last = m; } }
  function draw() {
    const topC = flip() ? 0 : 1, botC = flip() ? 1 : 0;
    const who = c => bot ? (c === me ? `<span><b>Kamu</b> · ${ctWarna(c)}</span>` : `<span class="ava bot" aria-hidden="true">🤖</span><span><b>Bot ${CT_LV[O.level][0]}</b> · ${ctWarna(c)}${thinking ? ' <span class="lu-think"><i></i><i></i><i></i></span>' : ''}</span>`) : `<span><b>Pemain ${c + 1}</b> · ${ctWarna(c)}</span>`;
    $('#ctPlayers').innerHTML = [topC, botC].map(c => ctRow(c, !over && pos.turn === c, who(c))).join('');
    let t;
    if (over) {
      t = '🏁 <b>' + ctHasilTeks(over.hasil, over.sebab) + '</b>';
      if (bot) t += over.hasil === '1/2' ? '' : ((over.hasil === '1-0') === (me === 0) ? ' · Kamu menang! 🎉' : ' · Kamu kalah.');
    } else t = `Giliran: <b>${ctWarna(pos.turn)}</b>${pos.inCheck() ? ' · <b style="color:#E53935">Skak!</b>' : ''}${thinking ? ' · bot berpikir…' : ''}`;
    $('#ctInfo').innerHTML = t;
    ctMovesDraw(sans);
    $('#ctUndo').disabled = !moves.length || (bot && moves.length < 2 && me === 1);
    if (bot) { $('#ctRes').disabled = !!over; $('#ctLvHint').textContent = CT_LV[O.level][1]; } else $('#ctDraw').disabled = !!over;
    board.render();
  }
  function finish() {
    if (bot && O.level !== 'easy' && ctLogged() && moves.length >= 6) gRpc('catur_rekam', { p_hasil: over.hasil, p_langkah: ctRekam(moves) }).catch(() => {});
  }
  function afterMove() {
    const st = pos.status();
    if (st.over) { over = st; finish(); }
    draw();
    if (!over && bot && pos.turn !== me) botTurn();
  }
  async function botTurn() {
    const g = ++gen, lv = O.level; thinking = true; draw();
    const t0 = Date.now(); let r = {};
    try { const h = await ctHint(pos, lv, moves); r = await ctThink({ moves: moves.slice(), level: lv, book: h.book, bonus: h.bonus }); } catch (e) { r = {}; }
    const wait = lv === 'easy' ? 700 : 400, dt = Date.now() - t0;
    if (dt < wait) await ctSleep(wait - dt);
    if (stopped || g !== gen) return;
    thinking = false;
    const m = (r && r.uci && pos.parse(r.uci)) || pos.legal()[0];
    if (m) { doMove(m); afterMove(); } else draw();
  }
  function newGame() {
    gen++; thinking = false; moves = []; sans = []; over = null; last = 0; pos = new Catur.Pos(); flipMan = null; board.clear();
    if (bot) me = O.warna === 'hitam' ? 1 : O.warna === 'putih' ? 0 : (Math.random() < 0.5 ? 0 : 1);
    draw(); if (bot && pos.turn !== me) botTurn();
  }
  $('#ctFlip').onclick = () => { flipMan = !flip(); draw(); };
  $('#ctNew').onclick = newGame;
  $('#ctUndo').onclick = () => {
    gen++; thinking = false;
    let k = bot ? (pos.turn === me ? 2 : 1) : 1; k = Math.min(k, moves.length);
    if (bot && me === 1 && moves.length - k < 1) k = moves.length - 1;
    if (!k) return;
    moves.length -= k; sans.length -= k; over = null; replay(); board.clear(); draw();
    if (bot && pos.turn !== me) botTurn();
  };
  if (bot) {
    $('#ctRes').onclick = async () => { if (over || !(await konfirm('Menyerah?'))) return; gen++; thinking = false; over = { over: true, hasil: me === 0 ? '0-1' : '1-0', sebab: 'menyerah' }; finish(); draw(); };
    $('#ctLv').onchange = () => { O.level = $('#ctLv').value; ctSave(); draw(); };
  } else $('#ctDraw').onclick = async () => { if (over || !(await konfirm('Sepakat remis?'))) return; over = { over: true, hasil: '1/2', sebab: 'remis disepakati' }; draw(); };
  gCleanup = () => { stopped = true; gen++; ctAiStop(); };
  draw();
  if (bot && pos.turn !== me) botTurn();
}

/* =================== BOT LAWAN BOT (tonton) =================== */
async function caturTonton() {
  document.title = 'Catur bot lawan bot';
  await ctBookLoad();
  if (!/^#games\/catur\/tonton$/i.test(location.hash)) return;
  const O = CT_OPT; O.lw = O.lw || 'normal'; O.lb = O.lb || 'normal'; O.speed = O.speed || 1000;
  let stopped = false, gen = 0, paused = false, thinking = false, over = null, flipMan = false;
  let moves = [], sans = [], pos = new Catur.Pos(), last = 0;
  const opt = (cur) => Object.keys(CT_LV).map(k => `<option value="${k}"${k === cur ? ' selected' : ''}>${CT_LV[k][0]}</option>`).join('');
  app.innerHTML = `<a class="back" href="#games/catur">Lobi Catur</a>
    <div class="lu-top"><h1>Catur</h1><span class="lu-vis">Bot lawan bot</span></div>
    <div id="ctPlayers" class="lu-players"></div><div id="ctInfo" class="lu-info"></div>
    <div id="ctBoardHost"></div><div class="ct-moves" id="ctMoves"></div>
    <div class="lu-ctrl" id="ctCtrl">
      <label class="chk">Putih <select id="ctLw">${opt(O.lw)}</select></label>
      <label class="chk">Hitam <select id="ctLb">${opt(O.lb)}</select></label>
      <label class="chk">Kecepatan <select id="ctSp"><option value="2500">Lambat</option><option value="1000">Normal</option><option value="250">Cepat</option></select></label>
      <button type="button" class="mini" id="ctPause">Jeda</button>
      <button type="button" class="mini" id="ctFlip">Putar papan</button>
      <button type="button" class="btn" id="ctNew">Game baru</button></div>`;
  $('#ctSp').value = String(O.speed);
  if ($('#ctSp').value !== String(O.speed)) $('#ctSp').value = '1000';
  const board = ctBoard($('#ctBoardHost'), { pos: () => pos, last: () => last, flip: () => flipMan, color: () => -2, can: () => false, move: () => {} });
  const lvOf = c => (c ? O.lb : O.lw);
  function draw() {
    const topC = flipMan ? 0 : 1, botC = flipMan ? 1 : 0;
    const who = c => `<span class="ava bot" aria-hidden="true">🤖</span><span><b>Bot ${CT_LV[lvOf(c)][0]}</b> · ${ctWarna(c)}${thinking && pos.turn === c ? ' <span class="lu-think"><i></i><i></i><i></i></span>' : ''}</span>`;
    $('#ctPlayers').innerHTML = [topC, botC].map(c => ctRow(c, !over && pos.turn === c, who(c))).join('');
    $('#ctInfo').innerHTML = over ? '🏁 <b>' + ctHasilTeks(over.hasil, over.sebab) + '</b>'
      : `Giliran: <b>${ctWarna(pos.turn)}</b>${pos.inCheck() ? ' · <b style="color:#E53935">Skak!</b>' : ''}${paused ? ' · dijeda' : ''}`;
    ctMovesDraw(sans);
    $('#ctPause').textContent = paused ? 'Lanjut' : 'Jeda'; $('#ctPause').disabled = !!over;
    board.render();
  }
  async function step() {
    if (stopped || paused || over || thinking) return;
    const g = ++gen, lv = lvOf(pos.turn); thinking = true; draw();
    const t0 = Date.now(); let r = {};
    try { const h = await ctHint(pos, lv, moves); r = await ctThink({ moves: moves.slice(), level: lv, book: h.book, bonus: h.bonus }); } catch (e) { r = {}; }
    const dt = Date.now() - t0; if (dt < O.speed) await ctSleep(O.speed - dt);
    if (stopped || g !== gen) return;
    thinking = false;
    const m = (r && r.uci && pos.parse(r.uci)) || pos.legal()[0];
    if (m) {
      sans.push(pos.san(m)); moves.push(pos.uci(m)); pos.make(m); last = m;
      const st = pos.status();
      if (st.over) over = st; else if (moves.length >= 400) over = { over: true, hasil: '1/2', sebab: 'batas 200 langkah' };
    }
    draw(); step();
  }
  $('#ctLw').onchange = () => { O.lw = $('#ctLw').value; ctSave(); draw(); };
  $('#ctLb').onchange = () => { O.lb = $('#ctLb').value; ctSave(); draw(); };
  $('#ctSp').onchange = () => { O.speed = +$('#ctSp').value; ctSave(); };
  $('#ctFlip').onclick = () => { flipMan = !flipMan; draw(); };
  $('#ctPause').onclick = () => { paused = !paused; draw(); if (!paused) step(); };
  $('#ctNew').onclick = () => { gen++; thinking = false; moves = []; sans = []; over = null; last = 0; pos = new Catur.Pos(); paused = false; board.clear(); draw(); step(); };
  gCleanup = () => { stopped = true; gen++; ctAiStop(); };
  draw(); step();
}

/* =================== ONLINE (kode room) =================== */
async function caturRoom(kode) {
  document.title = 'Catur ' + kode;
  if (!location.hash.toUpperCase().endsWith('/' + kode)) return;
  let ver = -1, S = null, busy = false, stopped = false, flipMan = null, sinceVer = Date.now();
  let pos = new Catur.Pos(), last = 0, sans = [];
  app.innerHTML = `<a class="back" href="#games/catur">Lobi Catur</a>
    <div class="lu-top"><h1>Catur <span class="lu-kode">${esc(kode)}</span></h1><button type="button" class="mini" id="ctCopy">Salin kode</button><button type="button" class="mini danger" id="ctOut">Keluar</button></div>
    <div id="ctBan" class="lu-banner" hidden></div>
    <div id="ctPlayers" class="lu-players"></div><div id="ctInfo" class="lu-info"></div>
    <div id="ctBoardHost"></div><div class="ct-moves" id="ctMoves"></div>
    <div class="lu-ctrl" id="ctCtrl"></div><p class="err" id="ctErr" role="alert"></p>`;
  const err = t => { const e = $('#ctErr'); if (e) e.textContent = t || ''; };
  const myC = () => (S && S.warna !== undefined ? S.warna : -1);
  const flip = () => (flipMan !== null ? flipMan : myC() === 1);
  const canMove = () => !!(S && S.status === 'main' && !busy && S.state && !S.state.hasil && S.state.g === myC());
  const board = ctBoard($('#ctBoardHost'), { pos: () => pos, last: () => last, flip, color: myC, can: canMove, move: sendMove });

  function draw() {
    const st = S.state, by = {};
    S.pemain.forEach(p => { by[p.warna] = p; });
    pos = new Catur.Pos(); last = 0;
    if (st) for (const u of st.langkah) { const m = pos.parse(u); if (!m) break; pos.make(m); last = m; }
    sans = (st && st.san) || [];
    const me = myC(), playing = S.status === 'main' && st && !st.hasil;
    const topC = flip() ? 0 : 1, botC = flip() ? 1 : 0;
    $('#ctPlayers').innerHTML = [topC, botC].map(c => {
      const p = by[c];
      const who = p ? avaHtml(p.id, p.nama) + `<span>${nameHtml(p.nama, p.role)} · ${ctWarna(c)}${c === me ? ' <em>(kamu)</em>' : ''}${p.id === S.host ? ' <b class="lu-host">Host</b>' : ''}</span>` : `<span><em>(menunggu teman…)</em> · ${ctWarna(c)}</span>`;
      return ctRow(c, playing && st.g === c, who);
    }).join('');
    loadPps(S.pemain.map(p => ({ uid: p.id, pv: p.pv })));
    const ban = $('#ctBan'); ban.hidden = true;
    const ctrl = $('#ctCtrl'); let info, btn = '';
    if (S.status === 'tunggu') {
      info = `Menunggu teman. Bagikan kode <b class="lu-kode">${esc(kode)}</b>. Kamu main sebagai <b>${ctWarna(me)}</b>.`;
    } else if (S.status === 'selesai' || (st && st.hasil)) {
      const h = st.hasil;
      info = '🏁 <b>' + ctHasilTeks(h, st.sebab) + '</b>' + (h === '1/2' ? '' : ((h === '1-0') === (me === 0) ? ' · Kamu menang! 🎉' : ' · Kamu kalah.'));
      btn = '<button type="button" class="btn" data-a="ulang">Main lagi</button>';
    } else {
      const g = st.g, p = by[g];
      info = `Giliran: <b>${ctWarna(g)}</b>${p ? ' (' + esc(p.nama) + ')' : ''}${g === me ? ' · <b>giliranmu</b>' : ''}${pos.inCheck() ? ' · <b style="color:#E53935">Skak!</b>' : ''}`;
      if (st.tawar !== null && st.tawar !== undefined) {
        ban.hidden = false;
        if (st.tawar === me) ban.textContent = 'Tawaran remis terkirim, menunggu jawaban lawan…';
        else { ban.innerHTML = 'Lawan menawarkan remis. <button type="button" class="mini" data-a="terima">Terima</button> <button type="button" class="mini" data-a="tolak">Tolak</button>'; }
      }
      btn = `<button type="button" class="mini" data-a="remis"${st.tawar === me ? ' disabled' : ''}>Tawarkan remis</button><button type="button" class="mini danger" data-a="menyerah">Menyerah</button><button type="button" class="btn" data-a="klaim" id="ctKlaim" hidden>Lawan hilang: klaim menang</button>`;
    }
    $('#ctInfo').innerHTML = info;
    ctrl.innerHTML = '<button type="button" class="mini" data-a="flip">Putar papan</button>' + btn;
    ctMovesDraw(sans);
    board.render();
  }
  async function call(fn, body) {
    err('');
    try { const r = await gRpc(fn, Object.assign({ p_kode: kode }, body || {})); if (r.error && r.error !== 'versi_beda') err(gErr(r)); } catch (e) { err(gNet(e)); }
    poll(true);
  }
  async function sendMove(m) {
    if (!canMove()) return;
    const st = S.state, uci = pos.uci(m), san = pos.san(m);
    pos.make(m);
    const res = pos.status(), fen = pos.fen(), langkah = st.langkah.concat(uci);
    const rekam = res.over ? ctRekam(langkah) : null;
    S.state = Object.assign({}, st, { langkah, san: (st.san || []).concat(san), g: 1 - st.g, fen, hasil: res.over ? res.hasil : null, sebab: res.over ? res.sebab : null, tawar: null });
    if (res.over) S.status = 'selesai';
    busy = true; draw(); err('');
    try {
      const r = await gRpc('catur_gerak', { p_kode: kode, p_ver: ver, p_uci: uci, p_san: san, p_fen: fen, p_hasil: res.over ? res.hasil : null, p_sebab: res.over ? res.sebab : null, p_rekam: rekam });
      if (r.error && r.error !== 'versi_beda') err(gErr(r));
    } catch (e) { err(gNet(e)); }
    busy = false; poll(true);
  }
  $('#ctCtrl').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b || !S) return;
    const a = b.dataset.a, lk = S.state ? S.state.langkah : [];
    if (a === 'flip') { flipMan = !flip(); draw(); }
    else if (a === 'remis') call('catur_seri', { p_aksi: 'tawar' });
    else if (a === 'menyerah') { if (await konfirm('Menyerah?')) call('catur_menyerah', { p_rekam: ctRekam(lk) }); }
    else if (a === 'klaim') call('catur_klaim', { p_rekam: ctRekam(lk) });
    else if (a === 'ulang') call('catur_ulang');
  };
  $('#ctBan').onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b || !S) return;
    if (b.dataset.a === 'terima') call('catur_seri', { p_aksi: 'terima', p_rekam: ctRekam(S.state.langkah) });
    else if (b.dataset.a === 'tolak') call('catur_seri', { p_aksi: 'tolak' });
  };
  $('#ctCopy').onclick = async () => { try { await navigator.clipboard.writeText(kode); $('#ctCopy').textContent = 'Tersalin!'; setTimeout(() => { const c = $('#ctCopy'); if (c) c.textContent = 'Salin kode'; }, 1500); } catch (e) { prompt('Kode room:', kode); } };
  $('#ctOut').onclick = async () => {
    if (S && S.status === 'main' && !(await konfirm('Keluar dari game yang sedang berjalan? Kamu dianggap kalah.'))) return;
    stopped = true; clearTimeout(gTimer);
    try { await gRpc('catur_keluar', { p_kode: kode }); } catch (e) {}
    location.hash = '#games/catur';
  };

  async function poll(force) {
    if (stopped) return;
    clearTimeout(gTimer);
    try {
      if (!busy) {
        let r = await gRpc('catur_status', { p_kode: kode, p_ver: force ? -1 : ver });
        if (stopped) return;
        if (r.error === 'bukan_pemain') {   // buka lewat link/kode: coba gabung otomatis
          const j = await gRpc('catur_gabung', { p_kode: kode });
          if (j.error === 'sudah_di_room' && j.kode) { location.hash = '#games/catur/' + j.kode; return; }
          if (j.error) { stopped = true; app.innerHTML = `<a class="back" href="#games/catur">Lobi Catur</a><section class="notice"><h2>Tidak bisa masuk</h2><p>${esc(gErr(j))}</p></section>`; return; }
          r = await gRpc('catur_status', { p_kode: kode, p_ver: -1 });
        }
        if (r.error) { stopped = true; app.innerHTML = `<a class="back" href="#games/catur">Lobi Catur</a><section class="notice"><h2>Room tidak tersedia</h2><p>${esc(gErr(r))}</p></section>`; return; }
        if (!r.sama && !busy) { S = r; ver = r.ver; sinceVer = Date.now(); draw(); }
        const k = $('#ctKlaim');
        if (k && S) k.hidden = !(S.status === 'main' && S.state && S.state.g !== myC() && Date.now() - sinceVer > 90000);
      }
    } catch (e) { err(gNet(e)); }
    if (!stopped) gTimer = setTimeout(poll, 1000);
  }
  gCleanup = () => { stopped = true; };
  poll(true);
}
