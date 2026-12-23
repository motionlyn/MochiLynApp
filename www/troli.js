/* TROLI + KALKULATOR di Harga Barang (v115).
   - Tombol "+" di tiap harga barang (dibuat app.js: stickerHtml) menambah ke troli. Troli: jumlah +/-, hapus, tambah manual, total, salin ringkasan, Reset.
   - Tombol troli mengambang (kanan bawah) (hanya di halaman Harga Barang: #harga dan #k0 ...) membuka Troli atau Kalkulator.
   - Kalkulator + - x / (tanpa eval), tombol "Total troli", C = reset. Troli disimpan di browser (localStorage, aman kalau gagal).
   Memakai: esc, toRupiah (app.js). */
(() => {
  'use strict';
  const KEY = 'harga_troli';
  let cart = [];
  try { const j = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(j)) cart = j.filter(x => x && typeof x.p === 'number' && x.q > 0 && x.n !== undefined).slice(0, 200); } catch (e) { /* abaikan */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) { /* abaikan */ } };
  const fmt = n => 'Rp ' + Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  const total = () => cart.reduce((a, x) => a + x.p * x.q, 0);
  const count = () => cart.reduce((a, x) => a + x.q, 0);
  const E = s => (typeof esc === 'function' ? esc(s) : String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  /* ---------- gaya ---------- */
  const st = document.createElement('style');
  st.textContent = `
.cart-add{position:absolute;right:7px;top:50%;width:22px;height:22px;margin-top:-11px;padding:0;border:0;border-radius:50%;background-color:var(--tag-ink);color:var(--tag);background-image:linear-gradient(currentColor,currentColor),linear-gradient(currentColor,currentColor);background-size:10px 2px,2px 10px;background-position:center;background-repeat:no-repeat;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .25s var(--ease,ease)}
.cart-add::before{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid var(--tag-ink);opacity:0;pointer-events:none}
.cart-add::after{content:"";position:absolute;inset:-10px -8px -10px -14px}
@media(hover:hover){.cart-add:hover{transform:scale(1.12)}}
.cart-add:active{transform:scale(.82)}
.cart-add.ok{animation:caPop .38s var(--ease,ease)}
.cart-add.ok::before{animation:caRing .55s ease-out}
@keyframes caPop{40%{transform:scale(1.28) rotate(90deg)}100%{transform:none}}
@keyframes caRing{from{opacity:.85;transform:scale(1)}to{opacity:0;transform:scale(2.3)}}
.sticker.has-cart{padding-right:38px}
.tr-fly{position:fixed;z-index:60;width:14px;height:14px;border-radius:50%;background:var(--tag-ink);border:2px solid var(--tag);pointer-events:none;will-change:transform}
.troli-bar{position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:50;display:flex;flex-direction:column;align-items:flex-end;gap:10px;pointer-events:none;animation:tbIn .5s var(--ease,ease) both}
@keyframes tbIn{from{opacity:0;transform:translateY(26px) scale(.8)}to{opacity:1;transform:none}}
.troli-bar>.tb-fab{pointer-events:auto}
.tb-fab{position:relative;width:46px;height:46px;padding:0;border:2px solid var(--ink);border-radius:50%;background:var(--ink);color:var(--bg);cursor:pointer;box-shadow:2px 2px 0 var(--ink);display:grid;place-items:center;-webkit-tap-highlight-color:transparent;transition:transform .2s var(--ease,ease)}
.tb-fab:active{transform:scale(.9)}
.tb-fab .ic{font-size:1.25rem;line-height:1;transition:transform .4s var(--ease,ease)}
.troli-bar.open .tb-fab .ic{transform:rotate(-14deg) scale(1.1)}
.tb-badge{position:absolute;top:-7px;right:-7px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:var(--danger);color:#fff;font-size:.72rem;font-weight:800;display:grid;place-items:center;border:2px solid var(--bg)}
.tb-badge[hidden]{display:none}
.troli-bar .tb-pop{display:flex;flex-direction:column;gap:2px;padding:6px;min-width:190px;border:2px solid var(--ink);border-radius:14px;background:var(--card);box-shadow:3px 3px 0 var(--ink);transform-origin:100% 100%;opacity:0;transform:translateY(10px) scale(.86);visibility:hidden;pointer-events:none;transition:opacity .2s,transform .35s var(--ease,ease),visibility 0s .35s}
.troli-bar.open .tb-pop{opacity:1;transform:none;visibility:visible;pointer-events:auto;transition:opacity .2s,transform .35s var(--ease,ease),visibility 0s}
.tb-pop button{font:inherit;font-weight:800;text-align:left;border:0;border-radius:9px;background:transparent;color:var(--ink);padding:10px;cursor:pointer;display:flex;justify-content:space-between;gap:10px;transition:background-color .2s,transform .2s var(--ease,ease)}
.tb-pop button:active{background:var(--line);transform:scale(.97)}
.troli-bar.open .tb-pop button{animation:tbItem .4s var(--ease,ease) both}
.troli-bar.open .tb-pop button+button{animation-delay:.06s}
@keyframes tbItem{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
#troliDlg{width:min(94vw,460px);padding:0;overflow:hidden;transform:translateY(32px) scale(.98);transition:opacity .25s,transform .42s cubic-bezier(.32,.72,0,1),overlay .42s allow-discrete,display .42s allow-discrete}
#troliDlg[open]{opacity:1;transform:none}
@starting-style{#troliDlg[open]{opacity:0;transform:translateY(32px) scale(.98)}}
@media(max-width:600px){#troliDlg{width:100vw;max-width:100vw;margin:auto 0 0;border-radius:20px 20px 0 0;border-bottom:0;transform:translateY(100%)}#troliDlg[open]{transform:none}@starting-style{#troliDlg[open]{transform:translateY(100%)}}}
.tr-shell{display:flex;flex-direction:column;max-height:88dvh}
.tr-head{display:flex;align-items:center;justify-content:space-between;padding:16px 18px 10px}
.tr-head h2{margin:0}
.tr-x{width:34px;height:34px;padding:0;border:0;border-radius:50%;background:var(--bg);color:var(--ink);font:inherit;font-size:.95rem;cursor:pointer;transition:transform .25s var(--ease,ease)}
.tr-x:active{transform:scale(.86) rotate(90deg)}
.tr-tabs{position:relative;display:grid;grid-template-columns:1fr 1fr;margin:0 18px 12px;padding:4px;background:var(--bg);border-radius:12px;isolation:isolate}
.tr-ind{position:absolute;z-index:-1;top:4px;bottom:4px;left:4px;width:calc(50% - 4px);border-radius:9px;background:var(--ink);transition:transform .42s var(--ease,ease);will-change:transform}
.tr-tabs.k .tr-ind{transform:translateX(100%)}
.tr-tabs button{padding:9px;font:inherit;font-weight:800;border:0;border-radius:9px;background:transparent;color:var(--ink);cursor:pointer;transition:color .3s}
.tr-tabs button[aria-selected="true"]{color:var(--bg)}
.tr-body{padding:0 18px 18px;overflow:auto;overscroll-behavior:contain}
.tr-row{display:grid;grid-template-columns:1fr auto;gap:4px 10px;padding:12px 0;border-top:1px solid var(--line)}
.tr-row b{overflow-wrap:anywhere}
.tr-row small{display:block;color:var(--muted)}
.tr-sub{font-weight:800;text-align:right}
.tr-step{display:flex;align-items:center;gap:6px}
.tr-step button,.tr-del{width:34px;height:34px;padding:0;font:inherit;font-weight:800;font-size:1.1rem;border:2px solid var(--ink);border-radius:9px;background:var(--card);color:var(--ink);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .18s var(--ease,ease),background-color .2s}
.tr-step button:active,.tr-del:active{transform:scale(.86)}
.tr-del{border-color:var(--danger);color:var(--danger);margin-left:auto}
.tr-q{display:inline-block;min-width:2ch;text-align:center;font-weight:800}
.tr-empty{text-align:center;padding:10px 0 4px}
.tr-ei{font-size:2.4rem;animation:trFloat 2.6s ease-in-out infinite}
@keyframes trFloat{50%{transform:translateY(-7px)}}
.tr-total{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:12px 0 4px;border-top:2px solid var(--ink);font-weight:800;font-size:1.25rem}
.tr-total[hidden]{display:none}
.tr-total b{display:inline-block;transform-origin:100% 50%}
.tr-man{display:grid;grid-template-columns:1fr 1fr 64px;gap:8px;margin:12px 0 4px}
.tr-man input{width:100%;min-width:0;padding:10px;font:inherit;border:2px solid var(--ink);border-radius:9px;background:var(--card);color:var(--ink)}
.tr-man button{grid-column:1/-1}
.tr-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.tr-act .btn{margin:0}
.kc-disp{padding:10px 12px;margin-bottom:10px;border:2px solid var(--ink);border-radius:10px;background:var(--bg);text-align:right;min-height:4.6rem}
.kc-pad button{transition:transform .15s var(--ease,ease),background-color .2s}
.kc-pad button:active{transform:scale(.92)}
.kc-ex{color:var(--muted);font-weight:600;overflow-wrap:anywhere;min-height:1.4em}
.kc-res{font-size:1.9rem;font-weight:800;overflow-wrap:anywhere}
.kc-pad{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.kc-pad button{padding:14px 0;font:inherit;font-size:1.2rem;font-weight:800;border:2px solid var(--ink);border-radius:10px;background:var(--card);color:var(--ink);cursor:pointer}
.kc-pad button.op{background:var(--tag);color:var(--tag-ink)}
.kc-pad button.eq{background:var(--ink);color:var(--bg)}
`;
  document.head.appendChild(st);

  /* ---------- animasi: hanya transform + opacity (jalan di GPU, ikut refresh rate layar 60/120/240 Hz) ---------- */
  const RM = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  const EASE = 'cubic-bezier(.22,.8,.26,1)';
  const anim = (el, kf, o) => { if (!el || !el.animate || RM()) return null; try { return el.animate(kf, Object.assign({ duration: 300, easing: EASE }, o)); } catch (e) { return null; } };
  const pop = el => anim(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: .4 }, { transform: 'scale(1)' }], { duration: 320 });

  /* ---------- troli ---------- */
  function addItem(n, l, p, q) {
    const k = n + '|' + l + '|' + p;
    const x = cart.find(y => y.k === k && !y.m);
    if (x) x.q += q; else cart.push({ k, n, l, p, q });
    save(); paintBar(); if (dlg && dlg.open && tab === 'troli') { paintList(); paintTotal(); }
  }

  function fly(from) {
    const fab = bar && bar.querySelector('.tb-fab');
    if (!fab || RM() || !from.animate) return;
    const a = from.getBoundingClientRect(), b = fab.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2, dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
    const d = document.createElement('i'); d.className = 'tr-fly';
    d.style.left = (ax - 7) + 'px'; d.style.top = (ay - 7) + 'px'; document.body.appendChild(d);
    const an = d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * .5}px,${dy * .5 - 46}px) scale(1.15)`, opacity: 1, offset: .45 }, { transform: `translate(${dx}px,${dy}px) scale(.3)`, opacity: .5 }], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)' });
    an.onfinish = () => { d.remove(); pop(fab); };
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('.cart-add');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const p = Number(b.dataset.cp);
    if (!isFinite(p)) return;
    addItem(b.dataset.cn || '', b.dataset.cl || '', p, 1);
    fly(b);
    b.classList.remove('ok'); void b.offsetWidth; b.classList.add('ok');
    setTimeout(() => b.classList.remove('ok'), 600);
  }, true);

  /* ---------- tombol troli mengambang ---------- */
  let bar = null, lastN = 0;
  const onHarga = () => /^#(harga$|k\d)/.test(location.hash);
  function paintBar() {
    if (!onHarga()) {
      if (bar) {
        const b = bar; bar = null; lastN = 0;
        const a = anim(b, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(22px) scale(.85)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
        if (a) a.onfinish = () => b.remove(); else b.remove();
      }
      return;
    }
    if (!bar) {
      bar = document.createElement('div'); bar.className = 'troli-bar';
      bar.innerHTML = '<div class="tb-pop"><button type="button" data-t="troli"></button><button type="button" data-t="kalk"><span>🧮 Kalkulator</span></button></div><button type="button" class="tb-fab" data-t="menu" aria-label="Troli dan kalkulator" aria-expanded="false"><span class="ic">🛒</span><span class="tb-badge" hidden></span></button>';
      bar.onclick = e => {
        const b = e.target.closest('button[data-t]'); if (!b) return;
        if (b.dataset.t === 'menu') { const o = bar.classList.toggle('open'); b.setAttribute('aria-expanded', String(o)); return; }
        bar.classList.remove('open'); openDlg(b.dataset.t);
      };
      document.body.appendChild(bar);
    }
    const n = count();
    const bd = bar.querySelector('.tb-badge'); bd.hidden = !n; bd.textContent = n > 99 ? '99+' : n;
    if (n > lastN) pop(bd); lastN = n;
    const th = n ? `<span>🛒 Troli · ${n}</span><span>${E(fmt(total()))}</span>` : '<span>🛒 Troli kosong</span>';
    const tb = bar.querySelector('.tb-pop [data-t="troli"]'); if (tb.dataset.h !== th) { tb.dataset.h = th; tb.innerHTML = th; }
  }
  document.addEventListener('click', e => { if (bar && !bar.contains(e.target)) bar.classList.remove('open'); });
  addEventListener('hashchange', paintBar);
  setInterval(paintBar, 1500);
  paintBar();

  /* ---------- dialog (dibuat sekali, tab dan baris diperbarui tanpa render ulang) ---------- */
  let dlg = null, tab = 'troli', expr = '', hasil = '';
  function openDlg(t) {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'troliDlg';
      dlg.innerHTML = `<div class="tr-shell"><div class="tr-head"><h2 id="trH">Troli</h2><button type="button" class="tr-x" data-a="close" aria-label="Tutup">✕</button></div>
        <div class="tr-tabs" role="tablist"><span class="tr-ind"></span><button type="button" role="tab" data-a="tab-troli" aria-selected="true">🛒 Troli</button><button type="button" role="tab" data-a="tab-kalk" aria-selected="false">🧮 Kalkulator</button></div>
        <div class="tr-body">
          <section class="tr-pane" id="pTroli"><div id="trList"></div><div class="tr-total" id="trTotal" hidden><span></span><b></b></div>
            <div class="tr-man"><input id="trN" placeholder="Nama (opsional)" autocomplete="off"><input id="trP" placeholder="Harga, mis. 2,5k" inputmode="text" autocomplete="off"><input id="trQ" type="number" min="1" value="1" aria-label="Jumlah"><button type="button" class="btn ghost" data-a="man">+ Tambah manual</button></div>
            <p class="note" id="trErr" style="margin:0;padding:4px 0;color:var(--danger)"></p>
            <div class="tr-act"><button type="button" class="btn" data-a="copy">Salin ringkasan</button><button type="button" class="btn ghost" data-a="reset">Reset troli</button></div></section>
          <section class="tr-pane" id="pKalk" hidden><div class="kc-disp"><div class="kc-ex" id="kcEx"></div><div class="kc-res" id="kcRes">0</div></div>
            <div class="kc-pad">${['C', '⌫', '÷', '×', '7', '8', '9', '−', '4', '5', '6', '+', '1', '2', '3', '=', '0', '000', '.', 'T'].map(k =>
              `<button type="button" data-k="${k}" class="${'÷×−+'.includes(k) ? 'op' : k === '=' ? 'eq' : ''}"${k === 'T' ? ' aria-label="Pakai total troli"' : ''}>${k === 'T' ? '🛒' : k}</button>`).join('')}</div></section>
        </div></div>`;
      document.body.appendChild(dlg);
      dlg.addEventListener('click', onClick);
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    }
    setTab(t === 'kalk' ? 'kalk' : 'troli', true);
    paintList(); paintTotal();
    if (!dlg.open) dlg.showModal();
  }
  function setTab(t, quiet) {
    tab = t;
    dlg.querySelector('.tr-tabs').classList.toggle('k', t === 'kalk');
    dlg.querySelectorAll('.tr-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.a === 'tab-' + t)));
    dlg.querySelector('#trH').textContent = t === 'kalk' ? 'Kalkulator' : 'Troli';
    const a = dlg.querySelector('#pTroli'), k = dlg.querySelector('#pKalk');
    a.hidden = t === 'kalk'; k.hidden = t !== 'kalk';
    if (!quiet) anim(t === 'kalk' ? k : a, [{ opacity: 0, transform: `translateX(${t === 'kalk' ? 18 : -18}px)` }, { opacity: 1, transform: 'none' }], { duration: 320 });
    if (t === 'kalk') paintKalk(); else { paintList(); paintTotal(); }
  }

  /* ---------- daftar troli: perbarui per baris + gerak FLIP (halus, tanpa kedip) ---------- */
  function mkRow(x) {
    const r = document.createElement('div'); r.className = 'tr-row'; r.dataset.k = x.k;
    r.innerHTML = '<div class="tr-info"><b></b><small></small></div><div class="tr-sub"></div><div class="tr-step"><button type="button" data-a="dec" aria-label="Kurangi">−</button><span class="tr-q"></span><button type="button" data-a="inc" aria-label="Tambah">+</button></div><div><button type="button" class="tr-del" data-a="del" aria-label="Hapus">✕</button></div>';
    return r;
  }
  function fillRow(r, x) {
    r.querySelector('b').textContent = x.n || 'Item manual';
    r.querySelector('small').textContent = x.l ? x.l + ' · ' + fmt(x.p) : fmt(x.p) + ' per item';
    const q = r.querySelector('.tr-q'), qs = String(x.q);
    if (q.textContent !== qs) { const had = q.textContent !== ''; q.textContent = qs; if (had) pop(q); }
    const s = r.querySelector('.tr-sub'), t = fmt(x.p * x.q); if (s.textContent !== t) s.textContent = t;
  }
  function sync(box) {
    const rows = new Map([...box.querySelectorAll('.tr-row')].map(r => [r.dataset.k, r]));
    const emp = box.querySelector('.tr-empty');
    if (!cart.length) {
      rows.forEach(r => r.remove());
      if (!emp) { box.innerHTML = '<div class="tr-empty"><div class="tr-ei">🛒</div><p class="note">Troli masih kosong. Tekan tombol <b>+</b> di harga barang, atau tambah manual di bawah.</p></div>'; anim(box.firstChild, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }]); }
      return;
    }
    if (emp) emp.remove();
    const fresh = []; let prev = null;
    cart.forEach(x => {
      let r = rows.get(x.k);
      if (!r) { r = mkRow(x); fresh.push(r); } else rows.delete(x.k);
      fillRow(r, x);
      const want = prev ? prev.nextSibling : box.firstChild;
      if (r !== want) box.insertBefore(r, want);
      prev = r;
    });
    rows.forEach(r => r.remove());
    fresh.forEach((r, i) => anim(r, [{ opacity: 0, transform: 'translateX(-16px) scale(.97)' }, { opacity: 1, transform: 'none' }], { delay: Math.min(i, 8) * 35, fill: 'backwards' }));
  }
  function paintList() {
    const box = dlg && dlg.querySelector('#trList'); if (!box) return;
    const first = new Map(); box.querySelectorAll('.tr-row').forEach(r => first.set(r.dataset.k, r.getBoundingClientRect().top));
    sync(box);
    box.querySelectorAll('.tr-row').forEach(r => {
      const f = first.get(r.dataset.k); if (f === undefined) return;
      const d = f - r.getBoundingClientRect().top;
      if (Math.abs(d) > 1) anim(r, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 340 });
    });
  }
  function paintTotal() {
    const t = dlg && dlg.querySelector('#trTotal'); if (!t) return;
    t.hidden = !cart.length; if (!cart.length) return;
    t.querySelector('span').textContent = `Total (${count()} item)`;
    const v = t.querySelector('b'), s = fmt(total());
    if (v.textContent !== s) { const had = v.textContent !== ''; v.textContent = s; if (had) pop(v); }
  }
  function removeAt(i, row) {
    if (row.classList.contains('leaving')) return;
    cart.splice(i, 1); save(); paintBar(); paintTotal();
    row.classList.add('leaving'); row.style.pointerEvents = 'none';
    const a = anim(row, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(28px) scale(.96)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    if (a) a.onfinish = paintList; else paintList();
  }

  /* ---------- kalkulator (tanpa eval) ---------- */
  const OPS = '+−×÷';
  function calc(s) {
    if (!s) return null;
    s = s.replace(/[+−×÷]+$/, '');
    if (!s) return null;
    if (s[0] === '−') s = '0' + s;
    const toks = s.match(/\d*\.?\d+|\d+\.|[+−×÷]/g);
    if (!toks) return null;
    const nums = [], ops = [];
    for (let i = 0; i < toks.length; i++) {
      if (i % 2 === 0) { const v = parseFloat(toks[i]); if (isNaN(v)) return null; nums.push(v); }
      else { if (!OPS.includes(toks[i])) return null; ops.push(toks[i]); }
    }
    // pertama × ÷
    for (let i = 0; i < ops.length;) {
      if (ops[i] === '×' || ops[i] === '÷') {
        if (ops[i] === '÷' && nums[i + 1] === 0) return null;
        nums.splice(i, 2, ops[i] === '×' ? nums[i] * nums[i + 1] : nums[i] / nums[i + 1]); ops.splice(i, 1);
      } else i++;
    }
    let r = nums[0];
    for (let i = 0; i < ops.length; i++) r = ops[i] === '+' ? r + nums[i + 1] : r - nums[i + 1];
    return isFinite(r) ? r : null;
  }
  const nf = n => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 8 });
  function paintKalk() {
    const ex = dlg.querySelector('#kcEx'), rs = dlg.querySelector('#kcRes'); if (!ex) return;
    ex.textContent = expr || ' ';
    if (hasil === 'err') { rs.textContent = 'Tidak bisa dihitung'; return; }
    const r = OPS.split('').some(o => expr.slice(1).includes(o)) ? calc(expr) : (expr ? parseFloat(expr) : 0);
    rs.textContent = r === null || isNaN(r) ? (expr ? '…' : '0') : nf(r);
  }
  function press(k) {
    hasil = '';
    const last = expr.slice(-1);
    if (k === 'C') expr = '';
    else if (k === '⌫') expr = expr.slice(0, -1);
    else if (k === '=') { const r = calc(expr); if (r === null) { if (expr) hasil = 'err'; } else expr = String(+r.toFixed(8)).replace(/e.*/, '') || '0'; }
    else if (k === 'T') { const t = String(total()); if (!expr || OPS.includes(last)) expr += t; }
    else if (OPS.includes(k)) { if (!expr) { if (k === '−') expr = '−'; } else if (OPS.includes(last)) expr = expr.slice(0, -1) + k; else expr += k; }
    else if (k === '.') { const cur = expr.split(/[+−×÷]/).pop(); if (!cur.includes('.')) expr += cur ? '.' : '0.'; }
    else if (k === '000') { if (/\d$/.test(expr) && !/(^|[+−×÷])0$/.test(expr)) expr += '000'; }
    else { if (/(^|[+−×÷])0$/.test(expr)) expr = expr.slice(0, -1) + k; else expr += k; }
    if (expr.length > 60) expr = expr.slice(0, 60);
    paintKalk();
  }

  /* ---------- klik di dalam dialog ---------- */
  async function onClick(e) {
    const kk = e.target.closest('button[data-k]');
    if (kk) { press(kk.dataset.k); return; }
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const a = b.dataset.a, row = b.closest('.tr-row'), i = row ? cart.findIndex(y => y.k === row.dataset.k) : -1;
    if (a === 'close') dlg.close();
    else if (a === 'tab-troli') setTab('troli');
    else if (a === 'tab-kalk') setTab('kalk');
    else if (a === 'inc' && i >= 0) { cart[i].q++; save(); fillRow(row, cart[i]); paintTotal(); paintBar(); }
    else if (a === 'dec' && i >= 0) { if (cart[i].q > 1) { cart[i].q--; save(); fillRow(row, cart[i]); paintTotal(); paintBar(); } else removeAt(i, row); }
    else if (a === 'del' && i >= 0) removeAt(i, row);
    else if (a === 'reset') {
      if (!cart.length) return;
      if (!(await konfirm('Kosongkan troli? Semua item dihapus.'))) return;
      cart = []; save(); paintList(); paintTotal(); paintBar();
    } else if (a === 'man') {
      const err = dlg.querySelector('#trErr'), n = dlg.querySelector('#trN').value.trim(), raw = dlg.querySelector('#trP').value.trim(), q = parseInt(dlg.querySelector('#trQ').value, 10);
      const p = typeof toRupiah === 'function' ? toRupiah(raw) : null;
      if (p === null || p <= 0) { err.textContent = 'Isi harga dengan benar, contoh 2,5k atau 28000.'; anim(err, [{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 220 }); return; }
      if (!(q >= 1 && q <= 9999)) { err.textContent = 'Jumlah minimal 1.'; return; }
      err.textContent = '';
      cart.push({ k: 'm' + Date.now() + Math.random(), n, l: '', p, q, m: 1 });
      save(); dlg.querySelector('#trN').value = ''; dlg.querySelector('#trP').value = ''; dlg.querySelector('#trQ').value = '1';
      paintList(); paintTotal(); paintBar();
    } else if (a === 'copy') {
      if (!cart.length) return;
      const t = cart.map(x => `${x.n || 'Item'}${x.l ? ' (' + x.l + ')' : ''} x${x.q} = ${fmt(x.p * x.q)}`).join('\n') + `\n\nTotal: ${fmt(total())}`;
      const ok = () => { const o = b.textContent; b.textContent = 'Tersalin ✓'; setTimeout(() => { b.textContent = o; }, 1200); };
      try { navigator.clipboard.writeText(t).then(ok, () => kabar(t)); } catch (x) { kabar(t); }
    }
  }
})();
