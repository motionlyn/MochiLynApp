/* WARNA BULATAN FOTO PROFIL (v138). Butuh chat-v4-setup.sql.
   Setiap avatar `.ava[data-uid]` otomatis diberi warna sesuai pilihan pemiliknya (cache 2 menit, diambil per 60 id lewat chat_ring_ambil).
   Format: "s:#rrggbb" solid | "g:#a,#b[,#c]" gradasi | "a:#a,#b[,#c]" gradasi berputar | "r" pelangi. Member..Editor: hanya solid dari RING_PALET; Admin ke atas: bebas.
   Memakai: rpc, tokenNow, chat, isOwner (app.js). Menyediakan: RING_PALET, ringApply(el, str), ringSet(uid, str), ringGet(uid). */
'use strict';
const RING_PALET = ['#ff4fa3', '#ff3b3b', '#ff9f1c', '#ffd60a', '#2ecc71', '#1abc9c', '#00b8d9', '#3b82f6', '#7c4dff', '#c026d3', '#ffffff', '#111111'];
(function () {
  const HEX = /^#[0-9a-f]{6}$/i, TTL = 120000, cache = new Map(), busy = new Set();
  function css(r) {
    if (!r) return null;
    const k = r[0], cs = r === 'r' ? [] : r.slice(2).split(',').filter(c => HEX.test(c));
    if (k === 's' && cs[0]) return { bg: `linear-gradient(${cs[0]},${cs[0]})`, an: false };
    if (k === 'g' && cs.length >= 2) return { bg: `linear-gradient(135deg,${cs.join(',')})`, an: false };
    if (k === 'a' && cs.length >= 2) return { bg: `conic-gradient(from var(--ang,0deg),${cs.join(',')},${cs[0]})`, an: true };
    if (k === 'r') return { bg: 'conic-gradient(from var(--ang,0deg),#ff3b3b,#ffd60a,#2ecc71,#00b8d9,#3b82f6,#c026d3,#ff3b3b)', an: true };
    return null;
  }
  window.ringApply = (el, r) => {
    const c = css(r);
    if (!c) { el.removeAttribute('data-ring'); el.style.removeProperty('--ringbg'); el._rg = ''; return; }
    el.setAttribute('data-ring', c.an ? 'a' : 's'); el.style.setProperty('--ringbg', c.bg); el._rg = r;
  };
  window.ringGet = uid => { const c = cache.get(+uid); return c ? c.r : ''; };
  window.efekGet = uid => { const c = cache.get(+uid); return c ? (c.e || '') : ''; };
  const FX = { star: ['✦', 'twinkle'], love: ['❤', 'rise'], snow: ['❄', 'fall'], rain: ['', 'rain'], sakura: ['🌸', 'fall'], bubble: ['', 'rise'], confetti: ['', 'fall'], firefly: ['•', 'fly'] };
  const CONF = ['#ff4fa3', '#ffd60a', '#00b8d9', '#2ecc71', '#7c4dff', '#ff9f1c'];
  function efekDraw(host, e) {
    let fx = host.querySelector(':scope > .fx');
    if (!e || !FX[e] || (host._fx === e && fx)) { if (!e || !FX[e]) { if (fx) fx.remove(); host._fx = ''; } return; }
    if (fx) fx.remove();
    host._fx = e; fx = document.createElement('div'); fx.className = 'fx'; fx.dataset.fx = e; fx.setAttribute('aria-hidden', 'true');
    const n = e === 'rain' ? 22 : e === 'star' ? 12 : 16, rnd = (a, b) => a + Math.random() * (b - a);
    let h = '';
    for (let i = 0; i < n; i++) {
      const t = e === 'rain' ? rnd(.7, 1.3) : e === 'star' ? rnd(1.6, 3.2) : rnd(3.5, 7), s = e === 'rain' ? 1.6 : e === 'bubble' ? rnd(8, 18) : e === 'confetti' ? rnd(5, 8) : rnd(9, 17);
      h += `<i style="--x:${rnd(0, 98).toFixed(1)}%;--y:${rnd(4, 88).toFixed(1)}%;--d:-${rnd(0, t).toFixed(2)}s;--t:${t.toFixed(2)}s;--s:${s.toFixed(1)}px;--dx:${rnd(-22, 22).toFixed(0)}px;--cc:${CONF[i % CONF.length]}">${FX[e][0]}</i>`;
    }
    fx.innerHTML = h; fx.dataset.an = FX[e][1]; host.prepend(fx);
  }
  window.efekDraw = efekDraw;
  const paintUid = uid => {
    document.querySelectorAll(`.ava[data-uid="${uid}"]`).forEach(el => { const r = ringGet(uid); if (el._rg !== r) ringApply(el, r); });
    document.querySelectorAll(`.fx-host[data-uid="${uid}"]`).forEach(el => efekDraw(el, efekGet(uid)));
  };
  window.ringSet = (uid, r) => { const c = cache.get(+uid); cache.set(+uid, { r: r || '', e: c ? c.e : '', t: Date.now() }); paintUid(+uid); };
  window.efekSet = (uid, e) => { const c = cache.get(+uid); cache.set(+uid, { r: c ? c.r : '', e: e || '', t: Date.now() }); paintUid(+uid); };

  let pend = false;
  async function scan() {
    pend = false;
    const want = new Set();
    document.querySelectorAll('.ava[data-uid], .fx-host[data-uid]').forEach(el => {
      const uid = +el.dataset.uid; if (!(uid >= 0) || el.dataset.uid === '') return;
      const c = cache.get(uid);
      if (c) { if (el.classList.contains('fx-host')) efekDraw(el, c.e || ''); else if (el._rg !== c.r) ringApply(el, c.r); if (Date.now() - c.t < TTL) return; }
      if (!busy.has(uid)) want.add(uid);
    });
    if (!want.size) return;
    let ok = false; try { ok = !!(isOwner() || (typeof chat !== 'undefined' && chat)); } catch (e) { /* abaikan */ }
    if (!ok) return;
    const all = [...want];
    for (let i = 0; i < all.length; i += 60) {
      const ids = all.slice(i, i + 60); ids.forEach(u => busy.add(u));
      try {
        const r = await rpc('chat_ring_ambil', { p_token: (typeof tokenNow === 'function' ? tokenNow() : '') || '', p_ids: ids });
        if (r && r.ring) ids.forEach(u => { cache.set(u, { r: r.ring[u] || '', e: (r.efek && r.efek[u]) || '', t: Date.now() }); paintUid(u); });
        else ids.forEach(u => cache.set(u, { r: '', t: Date.now() - TTL + 30000 }));   // belum ada SQL / gagal: coba lagi 30 dtk lagi
      } catch (e) { ids.forEach(u => cache.set(u, { r: '', t: Date.now() - TTL + 30000 })); }
      finally { ids.forEach(u => busy.delete(u)); }
    }
  }
  const kick = () => { if (!pend) { pend = true; Promise.resolve().then(scan); } };
  const start = () => { new MutationObserver(kick).observe(document.body, { childList: true, subtree: true }); kick(); setInterval(kick, 60000); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
