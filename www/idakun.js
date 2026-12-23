/* ID AKUN (v169): tampilkan nomor akun "#N" di elemen <span class="idk" data-uid="UID"></span>.
   Owner (uid 0) = #1. Akun Chat: nomor dari kolom chat_akun.no_akun (idakun-setup.sql); sebelum SQL dijalankan dipakai cadangan uid+1. */
(() => {
  'use strict';
  const cache = new Map([[0, 1]]);
  /* v170: ubah masukan "#5" / "5" / "@budi" / "budi" menjadi username. Tidak ketemu / bukan ID -> dikembalikan apa adanya (tanpa @). */
  const memo = new Map();

  /* v170: kartu hasil cari. Ketemu -> kartu profil + tombol aksi; tidak ketemu -> kartu "tidak ditemukan" (tanpa masuk chat).
     idKartu(wadah, masukan, { aksi: 'Mulai chat', ok: (username, data) => {...} })  |  idKosong(masukan) = HTML kartu "tidak ditemukan" */
  window.idKosong = function (q) {
    const t = String(q == null ? '' : q).trim();
    if (t.length < 2 && !/^#?\d$/.test(t)) return '<p class="note">Ketik minimal 2 huruf.</p>';
    return '<div class="idk-kartu idk-no" role="alert"><span class="idk-x" aria-hidden="true">?</span><div class="idk-t"><b>Username atau ID tidak ditemukan</b><small>“' + esc(t.replace(/^@/, '')) + '”</small></div></div>';
  };
  let seq = 0;
  window.idKartu = async function (host, q, o) {
    o = o || {};
    if (!host) return;
    const t = String(q == null ? '' : q).trim().replace(/^@/, '');
    if (!t) { host.innerHTML = ''; return; }
    const my = String(++seq); host.dataset.k = my;
    host.innerHTML = '<div class="idk-kartu"><span class="note">Mencari…</span></div>';
    let r = null;
    try { r = await rpc('akun_kartu', { p_q: t }); } catch (e) { r = null; }
    if (host.dataset.k !== my) return; // sudah ada pencarian yang lebih baru
    if (!r || typeof r !== 'object') {
      host.innerHTML = '<div class="idk-kartu idk-no" role="alert"><span class="idk-x" aria-hidden="true">!</span><div class="idk-t"><b>Belum bisa memeriksa akun</b><small>Jalankan idakun-setup.sql terbaru di Supabase, atau lanjut tanpa cek.</small></div><button type="button" class="mini" data-lanjut>Lanjut</button></div>';
      const b = host.querySelector('[data-lanjut]'); if (b) b.onclick = () => { host.innerHTML = ''; o.ok && o.ok(t, null); };
      return;
    }
    if (!r.ada) { host.innerHTML = idKosong(t); return; }
    let nm = typeof nameHtml === 'function' ? nameHtml(r.username, r.role) : esc(r.username);
    if (r.verif && typeof VF !== 'undefined' && nm.indexOf('class="vf"') < 0) nm = nm.replace('</span>', '</span>' + VF);
    host.innerHTML = '<div class="idk-kartu idk-ada">' + (typeof avaHtml === 'function' ? avaHtml(r.uid, r.username) : '') +
      '<div class="idk-t"><b>' + nm + '</b><small><span class="idk">#' + (+r.no || '?') + '</span> @' + esc(r.username) + '</small></div>' +
      '<button type="button" class="mini" data-aksi>' + esc((typeof o.aksi === 'function' ? o.aksi(r) : o.aksi) || 'Pilih') + '</button><button type="button" class="mini ghost" data-tutup aria-label="Tutup">✕</button></div>';
    host.querySelector('[data-aksi]').onclick = () => { host.innerHTML = ''; o.ok && o.ok(r.username, r); };
    host.querySelector('[data-tutup]').onclick = () => { host.innerHTML = ''; };
    if (r.pv > 0 && typeof loadPps === 'function') { try { await loadPps([{ uid: +r.uid, pv: +r.pv }]); } catch (e) { /* foto menyusul */ } }
  };

  window.idUser = async function (q) {
    const t = String(q == null ? '' : q).trim().replace(/^@/, '');
    if (!/^#?\d{1,9}$/.test(t)) return t;
    const n = +t.replace('#', '');
    if (n === 1) return (typeof OWNER_NAME !== 'undefined' && OWNER_NAME) || 'MochiLyn';
    if (memo.has(t)) return memo.get(t);
    try { const r = await rpc('akun_username', { p_q: t }); const u = typeof r === 'string' && r ? r : t; memo.set(t, u); return u; }
    catch (e) { return t; }
  };

  let tm = 0;
  function cat() {
    document.querySelectorAll('.idk').forEach(e => {
      const u = +e.dataset.uid; if (!(u >= 0) || !cache.has(u)) return;
      const t = '#' + cache.get(u); if (e.textContent !== t) e.textContent = t;
    });
  }
  async function isi() {
    const need = [...new Set([...document.querySelectorAll('.idk')].map(e => +e.dataset.uid).filter(u => u > 0 && !cache.has(u)))].slice(0, 100);
    if (need.length) {
      try { const r = await rpc('akun_no', { p_ids: need }); need.forEach(u => cache.set(u, r && r[u] != null ? +r[u] : u + 1)); }
      catch (e) { need.forEach(u => cache.set(u, u + 1)); }
    }
    cat();
  }
  const jadwal = () => { clearTimeout(tm); tm = setTimeout(isi, 120); };
  new MutationObserver(jadwal).observe(document.body, { childList: true, subtree: true });
  jadwal();
})();
