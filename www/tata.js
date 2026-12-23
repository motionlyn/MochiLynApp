/* TATA LETAK MENU HOME (v173): Owner mengatur posisi menu di Home ("Pilih menu"): urutan, dan menu mana yang tampil di bagian utama
   atau di "Menu Lainnya". Disimpan di tabel home_tata (home-tata-setup.sql), jadi semua pengunjung melihat susunan yang sama.
   - tataTerap(L): dipanggil viewMenu() (app.js) sebelum menu kustom dipasang; menyusun ulang tile bawaan sesuai tata letak.
   - tataPanel(): panel "Tata letak menu Home (Owner)" di bawah panel buka / tutup menu; hanya tampil saat login Owner.
   Tanpa SQL atau tanpa data tersimpan, urutan bawaan dipakai. Huruf A, B, C… di tiap tile mengikuti urutan baru.
   Memakai: app, esc, cfg, api, isOwner, viewMenu, route (app.js). */
'use strict';

const TATA = { L: null }; // { u: [kunci menu utama], l: [kunci Menu Lainnya] } atau null = bawaan
try { TATA.L = JSON.parse(localStorage.getItem('tata:v1') || 'null'); } catch (e) { TATA.L = null; }
const tataSimpanLokal = () => { try { TATA.L ? localStorage.setItem('tata:v1', JSON.stringify(TATA.L)) : localStorage.removeItem('tata:v1'); } catch (e) { /* abaikan */ } };
const tataKey = a => (a.getAttribute('href') || '').slice(1);

/* murni (tanpa DOM): gabungkan bawaan + tata letak tersimpan. Menu yang tidak tercatat (menu baru) tetap di bagian bawaannya. */
function tataSusun(defTop, defRest, L) {
  if (!L) return { u: defTop.slice(), l: defRest.slice() };
  const ada = new Set(defTop.concat(defRest)), seen = new Set(), u = [], l = [];
  const ambil = (dst, ks) => (ks || []).forEach(k => { if (ada.has(k) && !seen.has(k)) { seen.add(k); dst.push(k); } });
  ambil(u, L.u); ambil(l, L.l); ambil(u, defTop); ambil(l, defRest);
  return { u, l };
}

function tataBawaan() { // kondisi tile bawaan saat ini di halaman (belum disusun ulang) -> urutan DOM sekarang
  const nav = document.querySelector('#app .tiles'), rest = document.querySelector('#app #tRest .tiles-in');
  if (!nav || !rest) return null;
  const top = [...nav.children].filter(e => e.matches && e.matches('a.tile')), bot = [...rest.querySelectorAll('a.tile')];   // v179: tile menu kustom (.kz-tile) ikut diatur
  return { nav, rest, top, bot };
}

function tataTerap(L) {
  L = L === undefined ? TATA.L : L;
  const d = tataBawaan(); if (!d) return;
  const btn = document.getElementById('tMore'); if (!btn) return;
  const map = new Map(); d.top.concat(d.bot).forEach(e => map.set(tataKey(e), e));
  const s = tataSusun(d.top.map(tataKey), d.bot.map(tataKey), L);
  s.u.forEach(k => d.nav.insertBefore(map.get(k), btn));
  const ujung = [...d.rest.children].find(e => e.matches('.kz-kelola')); // tautan kelola (kalau ada) tetap paling bawah
  s.l.forEach(k => ujung ? d.rest.insertBefore(map.get(k), ujung) : d.rest.appendChild(map.get(k)));
  let n = 0; // huruf A, B, C... hanya untuk menu bawaan; menu kustom tetap memakai ikonnya sendiri
  s.u.concat(s.l).forEach(k => { const e = map.get(k); if (e.classList.contains('kz-tile')) return; const t = e.querySelector('.tile-key'); if (t) t.textContent = n < 26 ? String.fromCharCode(65 + n) : String(n + 1); n++; });
}

/* v179: dipanggil kzHome() (kustom.js) setelah kartu menu kustom dipasang: susun sesuai tata letak, lalu gambar ulang panel Owner supaya menu kustom ikut terdaftar */
function tataSetelahKustom() {
  try { tataTerap(); } catch (e) { /* pakai urutan bawaan */ }
  const p = document.querySelector('.tata-own'); if (!p) return;
  const o = p.open; p.remove(); tataPanel();
  const n = document.querySelector('.tata-own'); if (n && o) n.open = true;
}

/* ---------- panel Owner ---------- */
function tataPanel() {
  if (!isOwner() || document.querySelector('.tata-own')) return;
  const d = tataBawaan(); if (!d) return;
  const nama = new Map(); d.top.concat(d.bot).forEach(e => nama.set(tataKey(e), (e.querySelector('.tile-name') || {}).textContent || tataKey(e)));
  const D = { u: d.top.map(tataKey), l: d.bot.map(tataKey) };
  const box = document.createElement('details'); box.className = 'notice hm-own tata-own';
  const baris = (arr, bag) => arr.length ? arr.map((k, i) => `<div class="hm-row tata-r" data-k="${esc(k)}" data-b="${bag}"><span>${i + 1}. ${esc(nama.get(k))}</span><span class="tata-b"><button type="button" class="mini" data-a="up" aria-label="Naik"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" class="mini" data-a="dn" aria-label="Turun"${i === arr.length - 1 ? ' disabled' : ''}>▼</button><button type="button" class="mini" data-a="mv">${bag === 'u' ? '→ Lainnya' : '→ Utama'}</button></span></div>`).join('') : '<p class="hint">(kosong)</p>';
  const gambar = (st) => {
    box.innerHTML = `<summary><b>Tata letak menu Home (Owner)</b></summary>
      <p class="hint">Atur posisi menu dengan ▲ ▼. Tombol "→ Lainnya" / "→ Utama" memindahkan menu ke bagian lain. Perubahan langsung terlihat di atas; tekan <b>Simpan</b> supaya semua pengunjung melihatnya.</p>
      <div class="tata-sec"><b>Menu utama</b></div>${baris(D.u, 'u')}
      <div class="tata-sec"><b>Menu Lainnya</b></div>${baris(D.l, 'l')}
      <div class="tata-aksi"><button type="button" class="mini" data-s>Simpan</button><button type="button" class="mini ghost" data-r>Kembalikan bawaan</button></div>
      <p class="err tata-err" role="alert"></p><p class="hint tata-st">${st || ''}</p>`;
  };
  gambar('');
  (document.querySelector('.hm-own') || d.nav).after(box);
  const buka = st => { const o = box.open; gambar(st); box.open = o; };
  box.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const err = () => box.querySelector('.tata-err');
    if (b.dataset.a) {
      const r = b.closest('.tata-r'), k = r.dataset.k, bag = r.dataset.b, arr = bag === 'u' ? D.u : D.l, i = arr.indexOf(k);
      if (b.dataset.a === 'up' && i > 0) { arr.splice(i, 1); arr.splice(i - 1, 0, k); }
      else if (b.dataset.a === 'dn' && i >= 0 && i < arr.length - 1) { arr.splice(i, 1); arr.splice(i + 1, 0, k); }
      else if (b.dataset.a === 'mv') { arr.splice(i, 1); (bag === 'u' ? D.l : D.u)[bag === 'u' ? 'unshift' : 'push'](k); }
      tataTerap(D); buka('Belum disimpan.'); return;
    }
    if (b.hasAttribute('data-s')) {
      b.disabled = true; err().textContent = '';
      const t = new Date().toISOString(); let n = 0;
      const rows = D.u.map(k => ({ kunci: k, urutan: n++, lainnya: false, diubah: t })).concat(D.l.map(k => ({ kunci: k, urutan: n++, lainnya: true, diubah: t })));
      try {
        await api('/rest/v1/home_tata?on_conflict=kunci', { method: 'POST', body: rows, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
        TATA.L = { u: D.u.slice(), l: D.l.slice() }; tataSimpanLokal(); buka('Tersimpan. Pengunjung melihatnya maksimal 1 menit kemudian.');
      } catch (x) { b.disabled = false; err().textContent = 'Gagal menyimpan. Jalankan home-tata-setup.sql di Supabase dan pastikan login Owner.'; }
    } else if (b.hasAttribute('data-r')) {
      b.disabled = true; err().textContent = '';
      try {
        await api('/rest/v1/home_tata?kunci=not.is.null', { method: 'DELETE' });
        TATA.L = null; tataSimpanLokal(); viewMenu(); const o = document.querySelector('.tata-own'); if (o) o.open = true;
      } catch (x) { b.disabled = false; err().textContent = 'Gagal mengembalikan. Pastikan home-tata-setup.sql sudah dijalankan dan login Owner.'; }
    }
  };
}

/* ---------- ambil tata letak terbaru dari Supabase (semua pengunjung) ---------- */
async function tataRefresh() {
  try {
    const r = await fetch(cfg.SUPABASE_URL + '/rest/v1/home_tata?select=kunci,urutan,lainnya&order=urutan', { headers: { apikey: cfg.SUPABASE_ANON_KEY } });
    if (!r.ok) return;
    const rows = await r.json(); if (!Array.isArray(rows)) return;
    const L = rows.length ? { u: rows.filter(x => !x.lainnya).map(x => x.kunci), l: rows.filter(x => x.lainnya).map(x => x.kunci) } : null;
    if (JSON.stringify(L) === JSON.stringify(TATA.L)) return;
    TATA.L = L; tataSimpanLokal();
    const h = location.hash, p = document.querySelector('.tata-own');
    if ((!h || h === '#') && !(p && p.open)) route(); // jangan hapus susunan yang sedang diedit Owner
  } catch (e) { /* abaikan */ }
}
setInterval(tataRefresh, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tataRefresh(); });
tataRefresh();
tataTerap(); // route() pertama bisa jalan sebelum file ini termuat: susun tile yang sudah tampil
try { tataPanel(); } catch (e) { /* abaikan */ } // ...dan pasang panel Owner (Home mungkin sudah tergambar sebelum file ini termuat)
