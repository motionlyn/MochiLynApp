/* MENU ☰ (v121): tombol garis tiga di header membuka panel samping dengan 2 tab.
   - Fitur: pintasan (Chat Global, Chat pribadi, Bot MochaLyn, Scrape JS, Voice room: hanya yang tersedia untuk akun ini) + semua menu website.
   - Tema: Gaya 3D (bawaan) / Simple / Klasik, Warna New (magenta, bawaan) / Lama (hijau-kuning) / Hijau (hijau tua + hijau muda), dan Tampilan Auto / Terang / Gelap.
   Tombol bot / JS / voice dipindah dari header ke panel ini (tombolnya tetap ada tapi disembunyikan, panel hanya mengkliknya).
   Memakai: $ , esc dari app.js (dengan cadangan sendiri). */
(() => {
  'use strict';
  const q = (s, r) => (r || document).querySelector(s);
  const E = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* abaikan */ } return null; };

  /* ---------- tema ---------- */
  const gayaNow = () => { const g = LS('tema_gaya'); return g === 'lama' || g === 'hijau' ? g : 'new'; };
  const temaNow = () => { const t = LS('tema'); return t === 'terang' || t === 'gelap' ? t : 'auto'; };
  function pakaiGaya(g) {
    const h = document.documentElement;
    if (g === 'lama' || g === 'hijau') h.dataset.gaya = g; else delete h.dataset.gaya;
    const m = q('meta[name="theme-color"]'); if (m) m.setAttribute('content', g === 'lama' ? '#12342B' : g === 'hijau' ? '#0B3D26' : '#3A0F2E');
  }
  function pakaiTampilan(t) {
    const h = document.documentElement;
    if (t === 'auto') { delete h.dataset.tema; LS('tema', null); } else { h.dataset.tema = t; LS('tema', t); }
  }
  const uiNow = () => { const u = LS('tema_ui'); return u === 'simple' || u === 'klasik' ? u : '3d'; };
  function pakaiUi(u) { const h = document.documentElement; if (u === 'simple' || u === 'klasik') h.dataset.ui = u; else delete h.dataset.ui; }
  /* Lazy Load (v144, bawaan MATI): ON = hemat kuota. Gambar baru dimuat saat terlihat, Reels hanya memuat video yang sedang ditonton (video berikutnya cuma metadata). */
  const lazyNow = () => LS('lazy') === '1';
  let lazyOb = null;
  function pakaiLazy(on) {
    if (!on) { if (lazyOb) { lazyOb.disconnect(); lazyOb = null; } return; }
    const tandai = r => { if (r.querySelectorAll) r.querySelectorAll('img:not([loading])').forEach(i => { i.loading = 'lazy'; i.decoding = 'async'; }); };
    tandai(document);
    if (lazyOb || !document.body) return;
    lazyOb = new MutationObserver(ms => ms.forEach(x => x.addedNodes.forEach(n => { if (n.nodeType !== 1) return; if (n.tagName === 'IMG' && !n.hasAttribute('loading')) { n.loading = 'lazy'; n.decoding = 'async'; } tandai(n); })));
    lazyOb.observe(document.body, { childList: true, subtree: true });
  }
  pakaiGaya(gayaNow()); pakaiUi(uiNow());

  /* ---------- isi ---------- */
  const MENU = [
    ['#harga', 'Harga Barang'], ['#premium', 'Aplikasi Premium'], ['#games', 'Games'], ['#wabot', 'Bot WA'], ['#tools', 'Tools'], ['#voice', 'Voice Swaps'],
    ['#livecode', 'MochiLiveCode'], ['#upscale', 'Upscaling WebGL'], ['#efisien', 'Video/Foto Efisien'], ['#tele', 'Bot Tele'], ['#servermc', 'ServerMC'],
    ['#anime', 'AnimeLynn'], ['#bigjpg2', 'Upscaling Bigjpg v2'], ['#mochaai', 'Flery'], ['#alighlyn', 'AlighLyn'], ['#alighlyn2', 'AlighLyn v2'], ['#preset', 'Preset & Xml'], ['#tiktok', 'Bot TikTok'], ['#manga', 'MangaLynn'], ['#nimegami', 'Nimegami'], ['#down', 'MochiDown'], ['#esrgan', 'Real-ESRGAN'], ['#mochihd', 'MochiHD-Video'], ['#apirest', 'API REST'], ['#templateviral', 'Template Viral'], ['#girlfriendgpt', 'GirlfriendGPT'], ['#amzcloud', 'AMZ Clouds']
  ];
  // pintasan: [id tombol asli di header, label, ikon]
  const PINTAS = [['dmBtn', 'Chat pribadi', '✉'], ['botTop', 'Bot MochaLyn', '🤖'], ['jsBtn', 'Scrape JS', '{ }'], ['ssBtn', 'Scrape + Stream', '▶'], ['vcBtn', 'Voice room', '🎙']];

  const UI_INFO = { '3d': '3D: garis tebal dan bayangan keras (tampilan sekarang).', simple: 'Simple: datar, lapang, garis tipis, tombol bulat.', klasik: 'Klasik: tampilan website pada umumnya: bilah atas gelap, kartu dengan bayangan lembut, font sistem.' };

  /* ---------- profil (v139) ---------- */
  const masuk = () => { try { return !!(isOwner() || chat); } catch (e) { return false; } };
  function profilHtml() {
    if (!masuk()) {
      return `<div class="hmb-prof"><p class="hmb-hint" style="margin-top:0">Kamu belum masuk. Masuk atau daftar akun Chat untuk punya foto profil, role, dan jatah fitur.</p><div class="hmb-list"><button type="button" class="hmb-it" data-pf="masuk"><span class="hmb-ic">🔑</span>Masuk / Daftar</button><button type="button" class="hmb-it" data-btn="ownerBtn"><span class="hmb-ic">👑</span>Masuk Owner</button></div></div>`;
    }
    const own = isOwner(), uid = myUid(), nama = myName(), role = own ? 'owner' : (chat.role || 'member');
    const peran = own ? 'Owner' : roleNama(role);
    const fxOk = own || myRank() >= 2;
    const dm = document.getElementById('dmBtn'), sb = document.getElementById('saldoBar');
    return `<div class="hmb-prof"><div class="hmb-pcard fx-host" data-uid="${uid}"><span class="ava big" data-uid="${uid}" data-i="${avaInit(nama)}">${avaInner(uid, nama)}</span>
      <div class="hmb-pinfo"><div class="hmb-pname">${nameHtml(nama, role)}</div><small>Role: <b>${E(peran)}</b> <span class="idk" data-uid="${uid}"></span></small></div></div>
      <p class="hmb-sec">Efek profil</p>
      <div class="role-chips" id="hmbFx">${[['', 'Tidak ada'], ['star', '✦ Bintang'], ['love', '❤ Love'], ['snow', '❄ Salju'], ['rain', '🌧 Hujan'], ['sakura', '🌸 Sakura'], ['bubble', '🫧 Gelembung'], ['confetti', '🎊 Confetti'], ['firefly', '✨ Kunang-kunang']].map(([k, l]) => `<button type="button" class="role-chip${(typeof efekGet === 'function' ? efekGet(uid) : '') === k ? ' on' : ''}" data-fx="${k}"${k && !fxOk ? ' disabled' : ''}>${l}</button>`).join('')}</div>
      <p class="hmb-hint" id="hmbFxMsg">${fxOk ? 'Ketuk untuk memakai. Efek tampil di kartu profil.' : '🔒 Efek profil khusus Editor ke atas.'}</p>
      <div class="hmb-list">
        <button type="button" class="hmb-it" data-bn="pilih"><span class="hmb-ic">🖼</span>Pasang / ganti banner</button>
        <button type="button" class="hmb-it" data-bn="hapus" hidden><span class="hmb-ic">🗑</span>Hapus banner</button>
        <p class="hmb-hint" id="bnMsg" role="status"></p>
        <button type="button" class="hmb-it" data-pf="pp"><span class="hmb-ic">📷</span>Ubah foto &amp; warna bulatan</button>
        <button type="button" class="hmb-it" data-chat="1"><span class="hmb-ic">💬</span>Chat Global</button>
        ${dm && !dm.hidden ? '<button type="button" class="hmb-it" data-btn="dmBtn"><span class="hmb-ic">✉</span>Chat pribadi</button>' : ''}
        ${sb && !sb.hidden ? '<button type="button" class="hmb-it" data-pf="saldo"><span class="hmb-ic">💰</span>Saldo Mochi</button>' : ''}
        ${own ? '<button type="button" class="hmb-it" data-btn="userBtn"><span class="hmb-ic">👥</span>User &amp; Role</button>' : ''}
        ${own ? '<button type="button" class="hmb-it hmb-out" data-btn="ownerBtn"><span class="hmb-ic">↪</span>Keluar</button>' : '<button type="button" class="hmb-it hmb-out" data-pf="keluar"><span class="hmb-ic">↪</span>Keluar</button>'}
      </div></div>`;
  }
  const brandAsli = (() => { const a = q('header.top .brand'); return a ? a.innerHTML : ''; })();
  let brandSig = '';
  function brandSync() {
    const a = q('header.top .brand'); if (!a) return;
    let sig = '';
    try { sig = isOwner() ? 'o' : chat ? chat.username + '|' + chat.role : ''; } catch (e) { sig = ''; }
    if (sig === brandSig) return; brandSig = sig;
    if (!sig) { a.innerHTML = brandAsli; a.classList.remove('brand-me'); a.setAttribute('href', '#'); a.removeAttribute('aria-label'); return; }
    const own = isOwner(), uid = myUid(), nama = myName(), role = own ? 'owner' : chat.role;
    const rl = own ? 'Owner' : (ROLE_LABEL[role] || '');
    a.classList.add('brand-me'); a.setAttribute('aria-label', 'Profil ' + nama);
    a.innerHTML = `<b class="ava brand-ava" data-uid="${uid}" data-i="${avaInit(nama)}">${avaInner(uid, nama)}</b><span>${E(nama)}</span>${rl ? `<em class="brand-rl">${E(rl)}</em>` : ''}`;
  }
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('header.top .brand.brand-me'); if (!a) return;
    e.preventDefault(); window.menuBuka('profil');
  });
  setInterval(brandSync, 1000);
  let dlg = null, panel = null, tab = 'fitur', aktif = false, tmClose = 0, lastFocus = null;
  /* v155: Musik website + Pasang aplikasi pindah ke sini (dulu tombol mengambang) */
  const mzData = () => { try { return typeof mzInfo === 'function' ? mzInfo() : null; } catch (e) { return null; } };
  const mzTeks = i => !i.ada ? 'Belum ada lagu.' : !i.want ? 'Musik dimatikan di perangkat ini.' : i.mati ? 'Menu ini tanpa musik (diatur Owner).' : (i.judul ? 'Memutar: ' + i.judul : 'Siap diputar.');
  function musikHtml() {
    const i = mzData(); if (!i) return '';
    let own = false; try { own = isOwner(); } catch (e) { /* abaikan */ }
    return `<p class="hmb-sec">Musik website</p><div class="hmb-seg" data-k="musik"><button type="button" data-v="off" aria-pressed="${!i.want}">Mati</button><button type="button" data-v="on" aria-pressed="${i.want}">Nyala</button></div><p class="hmb-hint" id="hmbMzHint">${E(mzTeks(i))}</p><div class="hmb-vol"><label for="hmbMzVol">🔊 Volume <b id="hmbMzVolN">${Math.round((i.vol == null ? 0.35 : i.vol) * 100)}%</b></label><input type="range" id="hmbMzVol" min="0" max="100" step="1" value="${Math.round((i.vol == null ? 0.35 : i.vol) * 100)}" aria-label="Volume musik"></div>`
      + (own ? '<div class="hmb-list"><button type="button" class="hmb-it" data-mz="kelola"><span class="hmb-ic">✏</span>Kelola lagu</button><button type="button" class="hmb-it" data-mz="menu"><span class="hmb-ic">🎚</span>Atur lagu per menu</button></div>' : '');
  }
  function pasangHtml() {
    if (typeof window.pwaBisa !== 'function' || !window.pwaBisa()) return '';
    return '<p class="hmb-sec">Aplikasi</p><div class="hmb-list"><button type="button" class="hmb-it" data-pwa="1"><span class="hmb-ic">📲</span>Pasang aplikasi</button></div>';
  }
  document.addEventListener('mz-update', () => { const hh = q('#hmbMzHint'), i = mzData(); if (hh && i) hh.textContent = mzTeks(i); });
  const kzTabs = () => (typeof window.kzDaftar === 'function' ? window.kzDaftar('tab') : []);
  const tabsHtml = () => `<div class="hmb-tabs" role="tablist"><button type="button" role="tab" data-t="fitur" aria-selected="${tab === 'fitur'}">Fitur</button><button type="button" role="tab" data-t="profil" aria-selected="${tab === 'profil'}">Profil</button><button type="button" role="tab" data-t="tema" aria-selected="${tab === 'tema'}">Tema</button>${owner() ? `<button type="button" role="tab" data-t="kelola" aria-selected="${tab === 'kelola'}">⚙ Kelola</button>` : ''}${kzTabs().map(k => `<button type="button" role="tab" data-t="k:${E(k.slug)}" aria-selected="${tab === 'k:' + k.slug}">${E(k.ikon)} ${E(k.nama)}</button>`).join('')}</div>`;
  function isi() {
    let h = '';
    if (tab === 'fitur') {
      const ps = PINTAS.filter(p => { const b = document.getElementById(p[0]); return b && !b.hidden; });
      const svk = (typeof SVS !== 'undefined' && SVS) || {};
      h += `<p class="hmb-sec">Pintasan</p><div class="hmb-list"><button type="button" class="hmb-it" data-chat="1"><span class="hmb-ic">💬</span>Chat Global</button>`
        + ps.map(p => `<button type="button" class="hmb-it" data-btn="${p[0]}"><span class="hmb-ic">${E(p[2])}</span>${E(p[1])}</button>`).join('')
        + `<a class="hmb-it hmb-sv${svk.kelas ? ' ' + svk.kelas : ''}" data-sv="1" href="#statusserver" title="${E(svk.tip || 'Status server: memeriksa…')}"><span class="hmb-ic"><i class="hmb-dot"></i></span>Status Server <small>${E(svk.label || 'memeriksa…')}</small></a></div>`;
      h += musikHtml() + pasangHtml();
      const kzm = typeof window.kzDaftar === 'function' ? window.kzDaftar('menu', 'menu') : [];
      h += `<p class="hmb-sec">Menu website</p><div class="hmb-list">` + MENU.map(m => `<a class="hmb-it" href="${m[0]}"><span class="hmb-ic">›</span>${E(m[1])}</a>`).join('')
        + kzm.map(k => `<a class="hmb-it" href="#m/${E(k.slug)}"><span class="hmb-ic">${E(k.ikon)}</span>${E(k.nama)}</a>`).join('')
        + '</div>';
    } else if (tab === 'kelola') {
      h += owner() ? (typeof window.kzKelolaHtml === 'function' ? window.kzKelolaHtml() : '<p class="hmb-hint">Memuat…</p>') : '<p class="hmb-hint">Khusus Owner.</p>';
    } else if (tab.slice(0, 2) === 'k:') {
      const sl = tab.slice(2), kt = kzTabs().find(k => k.slug === sl);
      h += kt ? '<p class="hmb-hint kz-tabload">Memuat…</p>' : '<p class="hmb-hint">Tab ini tidak tersedia.</p>';
      if (kt) { const mine = tab; window.kzFrame(sl, 'kz-tabframe').then(f => { if (tab !== mine || !aktif) return; const b = q('#hmbBody', dlg); if (b) b.innerHTML = f; }).catch(() => { const b = q('.kz-tabload', dlg); if (tab === mine && b) b.textContent = 'Gagal memuat tab. Coba lagi nanti.'; }); }
    } else if (tab === 'profil') {
      h += profilHtml();
    } else {
      const g = gayaNow(), t = temaNow(), u = uiNow();
      h += `<p class="hmb-sec">Gaya</p><div class="hmb-seg hmb-seg3" data-k="ui"><button type="button" data-v="3d" aria-pressed="${u === '3d'}">3D<small>bawaan</small></button><button type="button" data-v="simple" aria-pressed="${u === 'simple'}">Simple</button><button type="button" data-v="klasik" aria-pressed="${u === 'klasik'}">Klasik</button></div>`
        + `<p class="hmb-hint" id="hmbUiHint">${UI_INFO[u]}</p>`
        + `<p class="hmb-sec">Warna</p><div class="hmb-seg hmb-seg3" data-k="gaya"><button type="button" data-v="new" aria-pressed="${g === 'new'}"><i class="hmb-sw sw-new"></i>New <small>bawaan</small></button><button type="button" data-v="lama" aria-pressed="${g === 'lama'}"><i class="hmb-sw sw-lama"></i>Lama</button><button type="button" data-v="hijau" aria-pressed="${g === 'hijau'}"><i class="hmb-sw sw-hijau"></i>Hijau</button></div>`
        + `<p class="hmb-sec">Tampilan</p><div class="hmb-seg" data-k="tampil"><button type="button" data-v="auto" aria-pressed="${t === 'auto'}">Auto</button><button type="button" data-v="terang" aria-pressed="${t === 'terang'}">Terang</button><button type="button" data-v="gelap" aria-pressed="${t === 'gelap'}">Gelap</button></div>`
        + `<p class="hmb-sec">Lazy Load</p><div class="hmb-seg" data-k="lazy"><button type="button" data-v="off" aria-pressed="${!lazyNow()}">Off <small>bawaan</small></button><button type="button" data-v="on" aria-pressed="${lazyNow()}">On</button></div><p class="hmb-hint">On = hemat kuota: gambar dimuat saat terlihat, Reels hanya memuat video yang sedang ditonton. Off = video berikutnya dimuat lebih awal supaya geser terasa instan.</p>`
        + `<p class="hmb-hint">Warna: New = magenta, Lama = hijau-kuning, Hijau = hijau tua + hijau muda. Semua pilihan disimpan di perangkat ini.</p>`;
    }
    q('#hmbBody', dlg).innerHTML = h;
    if (tab === 'profil' && masuk() && window.bnSegar) window.bnSegar();
    const tbar = q('.hmb-tabs', dlg); if (tbar) tbar.outerHTML = tabsHtml();
    dlg.querySelectorAll('.hmb-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === tab)));
  }
  /* Panel biasa (bukan <dialog>) supaya buka DAN tutup memakai transisi yang sama: hanya transform + opacity (jalan di GPU).
     Tutup: panel geser keluar + latar memudar bersamaan, lalu visibility dimatikan oleh CSS (tanpa timer yang bisa meleset). */
  const tutup = () => { if (!aktif) return; aktif = false; dlg.classList.remove('open'); dlg.setAttribute('aria-hidden', 'true'); panel.style.transform = ''; document.removeEventListener('keydown', onKey, true); if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* abaikan */ } } };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); tutup(); } };
  function bangun() {
    dlg = document.createElement('div'); dlg.id = 'menuDlg'; dlg.className = 'hmb-wrap'; dlg.setAttribute('aria-hidden', 'true');
    dlg.innerHTML = `<div class="hmb-back"></div><aside class="hmb-panel" role="dialog" aria-label="Menu" tabindex="-1"><div class="hmb-head"><strong>Menu</strong><button type="button" class="hmb-x" aria-label="Tutup">✕</button></div>${tabsHtml()}<div id="hmbBody" class="hmb-body"></div></aside>`;
    document.body.appendChild(dlg); panel = q('.hmb-panel', dlg);
    /* v176: slider volume musik */
    dlg.addEventListener('input', e => {
      if (e.target.id !== 'hmbMzVol') return;
      const v = Number(e.target.value) || 0, n = q('#hmbMzVolN', dlg);
      if (n) n.textContent = v + '%';
      if (typeof mzSetVol === 'function') mzSetVol(v / 100);
    });
    dlg.addEventListener('click', e => {
      if (e.target.classList.contains('hmb-back') || e.target.closest('.hmb-x')) return tutup();
      const tb = e.target.closest('.hmb-tabs button'); if (tb) { if (tab !== tb.dataset.t) { tab = tb.dataset.t; isi(); } return; }
      const sg = e.target.closest('.hmb-seg button');
      if (sg) {
        const k = sg.parentNode.dataset.k, v = sg.dataset.v;
        if (k === 'gaya') { LS('tema_gaya', v === 'lama' || v === 'hijau' ? v : null); pakaiGaya(v); } else if (k === 'ui') { LS('tema_ui', v === '3d' ? null : v); pakaiUi(v); const hh = q('#hmbUiHint', dlg); if (hh) hh.textContent = UI_INFO[v]; } else if (k === 'lazy') { LS('lazy', v === 'on' ? '1' : null); pakaiLazy(v === 'on'); } else if (k === 'musik') { if (typeof mzSet === 'function') mzSet(v === 'on'); } else pakaiTampilan(v);
        sg.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === sg)));   // tanpa gambar ulang: tidak kedip
        return;
      }
      const fx = e.target.closest('[data-fx]');
      if (fx && !fx.disabled) {
        const v = fx.dataset.fx, msg = q('#hmbFxMsg', dlg);
        fx.parentNode.querySelectorAll('[data-fx]').forEach(x => x.classList.toggle('on', x === fx));
        (async () => {
          try {
            const r = await (isOwner() ? rpc('chat_owner_set_efek', { p_efek: v }) : rpc('chat_set_efek', { p_token: chat.token, p_efek: v }));
            if (r.error) throw new Error(r.error);
            if (typeof efekSet === 'function') efekSet(myUid(), r.efek || '');
            if (msg) msg.textContent = v ? 'Efek dipakai ✓' : 'Efek dimatikan.';
          } catch (x) { if (msg) msg.textContent = String(x.message) === 'efek_khusus_editor' ? '🔒 Efek profil khusus Editor ke atas.' : 'Gagal menyimpan. Pastikan chat-v4-setup.sql sudah dijalankan.'; }
        })();
        return;
      }
      const pf = e.target.closest('[data-pf]');
      if (pf) {
        const k = pf.dataset.pf; tutup();
        setTimeout(() => {
          if (k === 'pp' && typeof openPp === 'function') openPp();
          else if (k === 'masuk') { if (typeof loginGo === 'function') loginGo(); else location.hash = '#login'; }
          else if (k === 'saldo') { const b = document.getElementById('saldoInfo'); if (b) b.click(); }
          else if (k === 'keluar') { const b = document.getElementById('chatOut'); if (b) b.click(); }
        }, 120);
        return;
      }
      const mzk = e.target.closest('[data-mz]');
      if (mzk) { const mk = mzk.dataset.mz; tutup(); setTimeout(() => { if (mk === 'menu') { if (typeof mzMenuAtur === 'function') mzMenuAtur(); } else if (typeof mzKelola === 'function') mzKelola(); }, 120); return; }
      if (e.target.closest('[data-pwa]')) { tutup(); setTimeout(() => { if (typeof pwaPasang === 'function') pwaPasang(); }, 120); return; }
      if (e.target.closest('a.hmb-it')) return tutup();
      const it = e.target.closest('.hmb-it');
      if (it && it.dataset.chat) { tutup(); location.hash = '#globalchat'; return; }
      if (it && it.dataset.btn) { const b = document.getElementById(it.dataset.btn); tutup(); if (b) setTimeout(() => b.click(), 120); }
    });
    // geser ke kiri untuk menutup (panel mengikuti jari, lalu menutup atau kembali)
    let x0 = 0, y0 = 0, dx = 0, drag = false, lock = false;
    panel.addEventListener('touchstart', e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; drag = false; lock = false; }, { passive: true });
    panel.addEventListener('touchmove', e => {
      if (lock) return; const t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
      if (!drag) { if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { lock = true; return; } if (mx < -10 && Math.abs(mx) > Math.abs(my)) { drag = true; panel.style.transition = 'none'; } else return; }
      dx = Math.min(0, mx); panel.style.transform = `translate3d(${dx}px,0,0)`;
    }, { passive: true });
    const lepas = () => { if (!drag) return; drag = false; panel.style.transition = ''; if (dx < -70) tutup(); else panel.style.transform = ''; };
    panel.addEventListener('touchend', lepas); panel.addEventListener('touchcancel', lepas);
  }
  function buka() {
    if (aktif) return;
    if (!dlg) bangun();
    tab = tab === 'tema' || tab === 'profil' || (tab === 'kelola' && owner()) ? tab : 'fitur'; isi(); if (window.kzMuat) window.kzMuat();
    lastFocus = document.activeElement; aktif = true;
    dlg.removeAttribute('aria-hidden');
    void dlg.offsetWidth;   // paksa gambar awal supaya transisi buka jalan
    requestAnimationFrame(() => { if (aktif) dlg.classList.add('open'); });
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => { if (aktif) panel.focus({ preventScroll: true }); }, 60);
  }

  /* ---------- tombol ☰ di header ---------- */
  function pasang() {
    const top = q('header.top'); if (!top || q('#menuBtn')) return;
    const b = document.createElement('button');
    b.id = 'menuBtn'; b.type = 'button'; b.className = 'dm-btn hmb-btn'; b.setAttribute('aria-label', 'Menu'); b.setAttribute('aria-haspopup', 'dialog');
    b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
    b.onclick = buka;
    top.insertBefore(b, top.firstChild);
  }
  document.addEventListener('kz-update', () => { if (aktif && dlg && tab.slice(0, 2) !== 'k:') isi(); });
  const owner = () => { try { return isOwner(); } catch (e) { return false; } };
  window.menuBuka = t => { if (t) tab = t; if (aktif) isi(); else buka(); };
  pasang(); brandSync(); pakaiLazy(lazyNow());
})();
