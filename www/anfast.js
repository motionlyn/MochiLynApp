/* v82: FOTO & GAMBAR ANIMELYN CEPAT.
   1) Foto profil (pp) disimpan permanen di browser (IndexedDB), jadi tampil seketika di kunjungan berikutnya, tanpa ambil ulang dari Supabase.
   2) Foto otomatis dimuat di SEMUA tempat yang menampilkan avatar (profil sendiri/orang lain, teman, pengikut, komentar, dll),
      tidak lagi bergantung pada membuka chat anime global dulu.
   3) Poster/banner: dimuat segera kalau terlihat di layar, tampil dengan fade-in, dicoba ulang sekali kalau gagal.
   Memakai dari app.js: ppCache, ppBusy, rpc, tokenNow, toBlobUrl, paintAva, paintMyAva, myUid, chat. Menggantikan loadPps. */
'use strict';
(function () {
  if (typeof ppCache === 'undefined' || typeof rpc !== 'function' || typeof toBlobUrl !== 'function') return;

  /* ---------- penyimpanan permanen ---------- */
  const DB = 'harga_pp_v1', ST = 'pp', MAXN = 400;
  let dbp = null;
  const db = () => dbp || (dbp = new Promise(ok => {
    try {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { const s = q.result.createObjectStore(ST, { keyPath: 'uid' }); s.createIndex('t', 't'); };
      q.onsuccess = () => ok(q.result);
      q.onerror = q.onblocked = () => ok(null);
    } catch (e) { ok(null); }
  }));
  const idbGet = async ids => {
    const d = await db(); const out = {}; if (!d) return out;
    return new Promise(ok => {
      try {
        const tx = d.transaction(ST, 'readonly'), s = tx.objectStore(ST);
        ids.forEach(u => { const r = s.get(u); r.onsuccess = () => { if (r.result) out[u] = r.result; }; });
        tx.oncomplete = tx.onerror = tx.onabort = () => ok(out);
      } catch (e) { ok(out); }
    });
  };
  const idbPut = async (uid, pv, data) => {
    const d = await db(); if (!d) return;
    try { d.transaction(ST, 'readwrite').objectStore(ST).put({ uid, pv, data, t: Date.now() }); } catch (e) { /* abaikan */ }
  };
  (async () => {   // bersihkan yang terlama kalau lebih dari MAXN
    await new Promise(r => setTimeout(r, 4000));
    const d = await db(); if (!d) return;
    try {
      const s = d.transaction(ST, 'readwrite').objectStore(ST);
      const c = s.count();
      c.onsuccess = () => {
        let extra = c.result - MAXN; if (extra <= 0) return;
        const cur = s.index('t').openCursor();
        cur.onsuccess = () => { const x = cur.result; if (x && extra-- > 0) { x.delete(); x.continue(); } };
      };
    } catch (e) { /* abaikan */ }
  })();

  /* ---------- loadPps baru ---------- */
  const none = new Set();       // uid yang pasti tidak punya foto (pv 0)
  const tried = new Map();      // uid -> waktu percobaan terakhir untuk pv yang belum diketahui
  const RETRY_MS = 60000;

  async function show(uid, pv, data) {
    ppCache[uid] = { pv, src: await toBlobUrl(data) };
    paintAva(uid);
    try { if (uid === myUid()) paintMyAva(); } catch (e) { /* abaikan */ }
  }

  window.loadPps = async function (list) {
    const want = new Map();
    for (const x of list || []) {
      if (!x) continue;
      const uid = +x.uid, pv = +x.pv;
      if (!(uid >= 0)) continue;
      if (pv === 0) { none.add(uid); continue; }       // server: tidak punya foto
      if (!pv || ppBusy.has(uid)) continue;           // pv -1 = belum diketahui, tetap dicoba
      const c = ppCache[uid];
      if (pv > 0 ? (c && c.pv >= pv) : (c && c.src)) continue;
      if (pv < 0 && (tried.get(uid) || 0) > Date.now() - RETRY_MS) continue;
      none.delete(uid);
      want.set(uid, Math.max(pv, want.has(uid) ? want.get(uid) : -1));
    }
    const ids = [...want.keys()];
    if (!ids.length) return;
    ids.forEach(u => ppBusy.add(u));
    try {
      const hit = await idbGet(ids), miss = [];
      for (const uid of ids) {
        const w = want.get(uid), h = hit[uid];
        if (h && h.data && (w < 0 ? h.pv >= 0 : h.pv >= w)) { try { await show(uid, h.pv, h.data); } catch (e) { miss.push(uid); } }
        else miss.push(uid);
      }
      const chunks = [];
      for (let i = 0; i < miss.length; i += 20) chunks.push(miss.slice(i, i + 20));
      await Promise.all(chunks.map(async ch => {
        let r = null;
        try { r = await rpc('chat_pp_ambil', { p_token: tokenNow(), p_ids: ch }); } catch (e) { r = null; }
        for (const uid of ch) {
          const w = want.get(uid), d = r && r.pp && r.pp[uid];
          if (!d) { tried.set(uid, Date.now()); if (r && r.pp) none.add(uid); continue; }
          try { await show(uid, w < 0 ? 0 : w, d); idbPut(uid, w < 0 ? 0 : w, d); } catch (e) { /* abaikan */ }
        }
      }));
    } catch (e) { /* abaikan */ } finally { ids.forEach(u => ppBusy.delete(u)); }
  };

  /* ---------- isi otomatis semua avatar yang masih kosong ---------- */
  let sT = 0;
  function scan() {
    sT = 0;
    const seen = new Set(), list = [];
    document.querySelectorAll('.ava[data-uid]').forEach(el => {
      const uid = +el.dataset.uid;
      if (!(uid >= 0) || seen.has(uid) || none.has(uid) || el.classList.contains('bot') || el.querySelector('img')) return;
      seen.add(uid); list.push({ uid, pv: -1 });
    });
    if (list.length) window.loadPps(list);
    // poster di dekat layar: langsung dimuat (jangan menunggu lazy-load)
    const W = innerWidth * 1.3, H = innerHeight * 1.3;
    document.querySelectorAll('img.an-pi[loading="lazy"]').forEach(im => {
      const r = im.getBoundingClientRect();
      if (r.top < H && r.bottom > -200 && r.left < W && r.right > -200) im.loading = 'eager';
    });
  }
  const kick = () => { if (!sT) sT = setTimeout(scan, 60); };
  const start = () => {
    new MutationObserver(kick).observe(document.body, { childList: true, subtree: true });
    kick();
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);

  /* foto sendiri: siapkan begitu AnimeLynn dibuka (tidak perlu ke chat dulu) */
  const mine = () => { try { if (chat && chat.uid) window.loadPps([{ uid: chat.uid, pv: chat.pv || -1 }]); else if (isOwner()) window.loadPps([{ uid: 0, pv: -1 }]); } catch (e) { /* abaikan */ } };
  window.addEventListener('hashchange', mine);
  setTimeout(mine, 300);

  /* ---------- poster/banner ---------- */
  document.addEventListener('load', e => { const t = e.target; if (t && t.classList && t.classList.contains('an-pi')) t.classList.add('ok'); }, true);
  document.addEventListener('error', e => {
    const t = e.target; if (!t || !t.classList || !t.classList.contains('an-pi')) return;
    if (t.dataset.r) { t.remove(); return; }        // sudah dicoba ulang: biarkan huruf awal sebagai gambar
    t.dataset.r = '1'; const s = t.getAttribute('src');
    setTimeout(() => { t.removeAttribute('src'); t.src = s; }, 1200);
  }, true);
})();
