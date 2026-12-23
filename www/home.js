/* HOME (v63): buka / tutup pilihan menu Home (Owner) + penghitung "N orang sedang membuka website". Butuh home-setup.sql.
   - Menu yang ditutup: pengguna biasa melihat "Ditutup sementara"; Owner tetap bisa membuka. Status di tabel home_menu, disalin ke localStorage supaya tidak berkedip.
   - Penghitung: tiap browser kirim ping (RPC home_ping) tiap 45 detik saat tab terlihat; angka kecil di bawah halaman. Kalau SQL belum dijalankan, penghitung tidak tampil.
   Memakai: app, esc, $, cfg, api, isOwner, viewMenu, route (app.js). */
'use strict';

const HM_MENU = [['harga', 'Harga Barang'], ['premium', 'Aplikasi Premium'], ['games', 'Games'], ['wabot', 'Bot WA'], ['tools', 'Tools'], ['voice', 'Voice Swaps'], ['manga', 'MangaLynn'],
  ['livecode', 'MochiLiveCode'], ['upscale', 'Upscaling WebGL'], ['efisien', 'Video/Foto Efisien'], ['tele', 'Bot Tele'], ['servermc', 'ServerMC'], ['anime', 'AnimeLynn'], ['bigjpg2', 'Upscaling Bigjpg v2'], ['mochaai', 'Flery'], ['alighlyn', 'AlighLyn'], ['alighlyn2', 'AlighLyn v2'], ['preset', 'Preset & Xml'], ['tiktok', 'Bot TikTok'], ['nimegami', 'Nimegami'], ['down', 'MochiDown'], ['esrgan', 'Real-ESRGAN'], ['mochihd', 'MochiHD-Video'], ['apirest', 'API REST'], ['templateviral', 'Template Viral'], ['girlfriendgpt', 'GirlfriendGPT'], ['amzcloud', 'AMZ Clouds']];
const HM = { tutup: {} };
const hmSave = () => { try { localStorage.setItem('hm:tutup', JSON.stringify(HM.tutup)); } catch (e) { /* abaikan */ } };
try { HM.tutup = JSON.parse(localStorage.getItem('hm:tutup') || '{}') || {}; } catch (e) { HM.tutup = {}; }

function hmKey(h) {
  if (!h || h === '#') return null;
  const x = h.slice(1), k = /^k\d+/.test(x) ? 'harga' : x.split(/[\/-]/)[0];
  return HM_MENU.some(m => m[0] === k) ? k : null;
}
/* dipanggil route(): kembalikan kunci menu kalau hash itu ditutup dan pengunjung bukan Owner */
function hmCek(h) { const k = hmKey(h); return k && HM.tutup[k] && !isOwner() ? k : null; }
function hmTutupView(k) {
  const n = (HM_MENU.find(m => m[0] === k) || [0, 'Menu'])[1];
  document.title = n + ' (ditutup)';
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>${esc(n)}</h1><section class="notice"><h2>Ditutup sementara</h2><p>Menu ini sedang ditutup. Coba lagi nanti.</p></section>`;
}

/* dipanggil viewMenu(): tandai tile yang ditutup + panel Owner */
function hmMenu() {
  document.querySelectorAll('#app .tiles a.tile').forEach(a => {
    const k = (a.getAttribute('href') || '').slice(1);
    if (!HM.tutup[k]) return;
    a.classList.add('tile-off');
    const s = a.querySelector('.tile-sub'); if (s) s.textContent = 'Ditutup sementara' + (isOwner() ? ' (Owner masih bisa buka)' : '');
  });
  if (isOwner()) hmOwnerPanel();
}
function hmOwnerPanel() {
  const nav = document.querySelector('#app .tiles'); if (!nav) return;
  const box = document.createElement('details'); box.className = 'notice hm-own';
  box.innerHTML = `<summary><b>Atur buka / tutup menu (Owner)</b></summary>
    <div class="hm-rows">${HM_MENU.map(([k, n]) => `<div class="hm-row"><span>${esc(n)}</span><button type="button" class="mini${HM.tutup[k] ? ' danger' : ''}" data-k="${k}">${HM.tutup[k] ? 'Ditutup · buka' : 'Terbuka · tutup'}</button></div>`).join('')}</div>
    <p class="hint">Dipakai kalau website ramai. Perubahan terlihat pengunjung maksimal 1 menit kemudian. Owner tetap bisa membuka menu yang ditutup.</p><p class="err hm-err" role="alert"></p>`;
  nav.after(box);
  box.onclick = async e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k, tutup = !HM.tutup[k], err = box.querySelector('.hm-err'); b.disabled = true; err.textContent = '';
    try {
      await api('/rest/v1/home_menu?on_conflict=kunci', { method: 'POST', body: { kunci: k, tutup, diubah: new Date().toISOString() }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      if (tutup) HM.tutup[k] = '1'; else delete HM.tutup[k];
      hmSave(); viewMenu(); const d = document.querySelector('.hm-own'); if (d) d.open = true;
    } catch (x) { b.disabled = false; err.textContent = 'Gagal menyimpan. Jalankan home-setup.sql di Supabase dan pastikan login Owner.'; }
  };
}
/* ambil status terbaru dari Supabase; kalau berubah, gambar ulang halaman Home / menu yang terpengaruh */
async function hmRefresh() {
  try {
    const r = await fetch(cfg.SUPABASE_URL + '/rest/v1/home_menu?select=kunci,tutup', { headers: { apikey: cfg.SUPABASE_ANON_KEY } });
    if (!r.ok) return;
    const t = {}; (await r.json()).forEach(x => { if (x.tutup) t[x.kunci] = '1'; });
    if (JSON.stringify(t) === JSON.stringify(HM.tutup)) return;
    HM.tutup = t; hmSave();
    const h = location.hash; if (!h || h === '#' || hmKey(h)) route();
  } catch (e) { /* abaikan */ }
}

/* ---------- penghitung pengunjung ---------- */
const HM_SID = (() => {
  const mk = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), n => n.toString(16).padStart(2, '0')).join('');
  try { let s = localStorage.getItem('hm:sid'); if (!s || s.length < 8) { s = mk(); localStorage.setItem('hm:sid', s); } return s; } catch (e) { return mk(); }
})();
async function hmPing() {
  if (document.hidden) return;
  try {
    const r = await fetch(cfg.SUPABASE_URL + '/rest/v1/rpc/home_ping', { method: 'POST', headers: { apikey: cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_sid: HM_SID }) });
    if (!r.ok) return;
    const n = await r.json(); if (typeof n !== 'number' || n < 1) return;
    let el = document.getElementById('onlineBar');
    if (!el) { el = document.createElement('div'); el.id = 'onlineBar'; el.className = 'online-bar'; app.after(el); }
    el.textContent = `● ${n} orang sedang membuka website`;
  } catch (e) { /* abaikan */ }
}
setInterval(() => { hmPing(); hmRefresh(); }, 45000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { hmPing(); hmRefresh(); } });
hmPing(); hmRefresh();
// route() pertama jalan sebelum file ini termuat: gambar ulang kalau halaman sekarang Home atau menu yang mungkin ditutup
{ const h = location.hash; if (!h || h === '#' || hmKey(h)) route(); }
