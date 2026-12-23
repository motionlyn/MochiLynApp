/* OWNER TAMBAHAN + CENTANG VERIFIKASI (v172). SQL: owner-multi-setup.sql.
   - verifLoad(): muat daftar username bercentang (verif_daftar) lalu tempelkan centang ke nama yang sudah tampil.
   - Ketuk "Mode Owner" di header (saat login Owner) -> Panel Owner:
       * Verifikasi akun: cari username / ID (#5) lalu beri / cabut centang (semua Owner).
       * Owner tambahan: daftar, tambah, hapus (hanya Owner utama).
   Memakai: rpc, isOwner, useDb, dlg, closeDlg, esc, nameHtml, VERIF, VF, idKartu (idakun.js), konfirm + kabar (dialog.js), $ (app.js). */
(() => {
  'use strict';
  const q = s => document.querySelector(s);
  let tLoad = 0;

  async function verifLoad() {
    if (typeof useDb === 'undefined' || !useDb) return;
    try {
      const r = await rpc('verif_daftar', {});
      if (!Array.isArray(r)) return;
      VERIF.clear(); r.forEach(u => VERIF.add(String(u).toLowerCase()));
      tLoad = Date.now(); verifPaint();
    } catch (e) { /* owner-multi-setup.sql belum dijalankan: hanya Owner yang bercentang */ }
  }
  window.verifLoad = verifLoad;
  // tempelkan centang ke nama yang tampil sebelum daftar selesai dimuat
  window.verifPaint = root => (root || document).querySelectorAll('.nm[data-vn]').forEach(el => {
    const nx = el.nextElementSibling;
    if (VERIF.has(el.dataset.vn) && !(nx && nx.classList.contains('vf'))) el.insertAdjacentHTML('afterend', VF);
  });
  const verifLepas = u => document.querySelectorAll('.nm[data-vn]').forEach(el => {
    const nx = el.nextElementSibling;
    if (el.dataset.vn === u && nx && nx.classList.contains('vf')) nx.remove();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - tLoad > 300000) verifLoad(); });
  verifLoad();

  /* ---------- Panel Owner ---------- */
  const ERR = {
    bukan_owner_utama: 'Hanya Owner utama yang boleh menambah atau menghapus Owner.',
    bukan_owner: 'Akun ini bukan Owner.',
    password_tidak_valid: 'Password minimal 8 karakter.',
    user_tidak_ada: 'Akun tidak ditemukan.',
    bukan_owner_tambahan: 'Akun itu bukan Owner tambahan.',
    gagal_buat_login: 'Gagal membuat login Owner.'
  };
  const er = r => (r && ERR[r.error] ? ERR[r.error] + (r.detail ? ' (' + r.detail + ')' : '') : 'Gagal. Coba lagi.');

  async function ownerPanel() {
    if (typeof isOwner !== 'function' || !isOwner()) return;
    let me = null;
    try { me = await rpc('owner_saya', {}); } catch (e) { me = null; }
    if (!me) return kabar('Jalankan owner-multi-setup.sql terbaru di Supabase dulu.');
    if (!me.owner) return kabar('Akun ini bukan Owner.');
    const root = !!me.root;
    const d = dlg('ownDlg', `<div class="own-p">
      <div class="own-h"><h3>Panel Owner</h3><button type="button" class="chat-x" id="ownX" aria-label="Tutup">×</button></div>
      <section class="own-s"><h4>Pembayaran QRIS</h4>
        <p class="hint">API key Dongtube / NexaPayz, pilih QRIS utama, dan lihat saldo gateway. Khusus Owner.</p>
        <button type="button" class="btn" id="ownQris">Atur QRIS (API key)</button></section>
      <section class="own-s"><h4>Verifikasi akun</h4>
        <p class="hint">Cari username atau ID (#5), lalu beri atau cabut centang ✓ di namanya. Semua Owner otomatis bercentang.</p>
        <form id="ownV" class="dm-new"><input id="ownVq" placeholder="Username atau ID (#5)" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="30"><button class="mini">Cari</button></form>
        <div id="ownVc"></div></section>
      <section class="own-s"><h4>Owner tambahan</h4>
        <ul class="own-l" id="ownL"><li class="note">Memuat…</li></ul>
        ${root ? `<p class="hint">Owner tambahan punya kuasa penuh seperti Owner utama. Dia masuk lewat tombol Owner memakai username-nya dan password yang kamu atur di sini.</p>
        <form id="ownA" class="dm-new"><input id="ownAq" placeholder="Username atau ID (#5)" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="30"><button class="mini">Cari</button></form>
        <div id="ownAc"></div>` : '<p class="hint">Hanya Owner utama yang bisa menambah atau menghapus Owner.</p>'}</section>
    </div>`);
    q('#ownX').onclick = () => closeDlg('ownDlg');
    q('#ownQris').onclick = () => { closeDlg('ownDlg'); if (typeof openCfg === 'function') openCfg(); else kabar('Menu QRIS belum termuat. Muat ulang halaman.'); };

    // --- verifikasi ---
    q('#ownV').onsubmit = e => {
      e.preventDefault();
      idKartu(q('#ownVc'), q('#ownVq').value, {
        aksi: r => (r.role === 'owner' || r.role === 'coowner') ? 'Sudah Owner ✓' : r.verif ? 'Cabut centang' : 'Beri centang ✓',
        ok: async (u, r) => {
          if (!r) return;
          if (r.role === 'owner' || r.role === 'coowner') return kabar('Owner sudah otomatis bercentang.');
          try {
            const x = await rpc('verif_atur', { p_cari: u, p_nilai: !r.verif });
            if (!x || !x.ok) return kabar(er(x));
            const k = String(x.username).toLowerCase();
            if (x.verif) { VERIF.add(k); verifPaint(); } else { VERIF.delete(k); verifLepas(k); }
            kabar(x.verif ? `@${x.username} sekarang bercentang ✓` : `Centang @${x.username} dicabut.`);
          } catch (err) { kabar('Gagal. Coba lagi.'); }
        }
      });
    };

    // --- daftar owner tambahan ---
    const isi = async () => {
      const ul = q('#ownL'); if (!ul) return;
      try {
        const l = await rpc('owner_daftar', {});
        if (!Array.isArray(l)) { ul.innerHTML = '<li class="note">Tidak bisa memuat daftar.</li>'; return; }
        ul.innerHTML = l.length
          ? l.map(o => `<li class="own-r"><span>${nameHtml(o.username, 'coowner')} <span class="idk">#${+o.no || '?'}</span></span>${root ? `<button type="button" class="mini" data-del="${esc(o.username)}">Hapus</button>` : ''}</li>`).join('')
          : '<li class="note">Belum ada Owner tambahan.</li>';
      } catch (err) { ul.innerHTML = '<li class="note">Tidak bisa memuat daftar.</li>'; }
    };
    isi();
    if (!root) return;
    q('#ownL').onclick = async e => {
      const b = e.target.closest('button[data-del]'); if (!b) return;
      const u = b.dataset.del;
      if (!(await konfirm(`Hapus @${u} dari Owner? Login Owner-nya dihapus, akun Chat-nya tetap ada sebagai Member.`, { ya: 'Hapus', bahaya: true }))) return;
      try {
        const x = await rpc('owner_hapus', { p_cari: u });
        if (!x || !x.ok) return kabar(er(x));
        VERIF.delete(String(u).toLowerCase()); verifLepas(String(u).toLowerCase());
        kabar(`@${u} bukan Owner lagi.`); isi();
      } catch (err) { kabar('Gagal. Coba lagi.'); }
    };

    // --- tambah owner / atur ulang password ---
    q('#ownA').onsubmit = e => {
      e.preventDefault();
      idKartu(q('#ownAc'), q('#ownAq').value, {
        aksi: r => r.role === 'coowner' ? 'Atur ulang password' : 'Jadikan Owner',
        ok: (u, r) => {
          if (r && r.uid === 0) return kabar('Itu Owner utama.');
          const host = q('#ownAc');
          host.innerHTML = `<form class="own-pw"><p class="hint">Password login Owner untuk <b>@${esc(u)}</b> (minimal 8 karakter). Dia masuk lewat tombol Owner: username <b>${esc(u)}</b> + password ini.</p>
            <input type="password" id="ownPw" minlength="8" maxlength="72" autocomplete="new-password" placeholder="Password Owner" required>
            <div class="row"><button class="mini">Simpan</button><button type="button" class="mini ghost" data-batal>Batal</button></div><p class="err" id="ownErr" role="alert"></p></form>`;
          host.querySelector('[data-batal]').onclick = () => { host.innerHTML = ''; };
          host.querySelector('form').onsubmit = async ev => {
            ev.preventDefault();
            try {
              const x = await rpc('owner_tambah', { p_cari: u, p_password: q('#ownPw').value });
              if (!x || !x.ok) { q('#ownErr').textContent = er(x); return; }
              VERIF.add(String(x.username).toLowerCase()); verifPaint();
              host.innerHTML = ''; q('#ownAq').value = '';
              kabar(`@${x.username} sekarang Owner. Login: username ${x.username} + password tadi.`); isi();
            } catch (err) { q('#ownErr').textContent = 'Gagal. Coba lagi.'; }
          };
          q('#ownPw').focus();
        }
      });
    };
  }
  window.ownerPanel = ownerPanel;

  const tag = document.getElementById('ownerTag');
  if (tag) {
    tag.title = 'Buka Panel Owner'; tag.setAttribute('role', 'button'); tag.tabIndex = 0;
    tag.addEventListener('click', ownerPanel);
    tag.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ownerPanel(); } });
  }
})();
