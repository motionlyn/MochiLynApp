/* STATUS SERVER (v304): menu Home "Status Server", halaman #statusserver.
   Peluncur panel (tele-bot/start-semua.js) melapor tiap 60 detik ke Supabase (server-status-v304.sql: panel_hb / panel_status_get).
   Halaman ini membaca panel_status_get() tiap 20 detik (berhenti saat tab tersembunyi / pindah halaman) dan menghitung mundur umur laporan tiap detik.
   Online = laporan < 3 menit; Terlambat = 3-10 menit (kemungkinan panel dibekukan host); Offline = lebih lama / belum pernah.
   Memakai: app, esc, rpc (app.js). */
'use strict';

const SVS = { d: null, err: '', at: 0, tm: 0, tick: 0 };

function svsDur(s) {
  s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? `${h} j ${m} m` : m ? `${m} m ${s % 60} d` : `${s} d`;
}
function svsMb(mb) { return mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : Math.round(mb) + ' MB'; }
function svsBar(p, warn) { p = Math.max(0, Math.min(100, p)); return `<div class="svs-bar"><i style="width:${p}%;background:${p >= 90 ? '#e5484d' : p >= warn ? '#f5a524' : '#30a46c'}"></i></div>`; }
function svsSpark(arr, key, maks) {
  const v = (arr || []).map(e => Number(e[key])).filter(x => isFinite(x));
  if (v.length < 2) return '<small class="hint">Grafik muncul setelah beberapa laporan.</small>';
  const top = maks || Math.max(1, ...v), W = 300, H = 46, pts = v.map((x, i) => `${(i / (v.length - 1) * W).toFixed(1)},${(H - Math.min(1, x / top) * (H - 4) - 2).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="svs-spark"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}
function svsStatus() {
  const d = SVS.d;
  if (!d || !d.ada) return { cls: 'wa-badge', t: 'Belum pernah ada laporan dari panel', umur: null };
  const umur = d.umur + (Date.now() - SVS.at) / 1000;
  if (umur < 180) return { cls: 'wa-badge wa-ok', t: 'Server online', umur };
  if (umur < 600) return { cls: 'wa-badge wa-wait', t: 'Laporan terlambat (panel mungkin dibekukan)', umur };
  return { cls: 'wa-badge', t: 'Server offline / tidak melapor', umur };
}
/* tombol kecil di header: hijau = online, merah = tidak melapor, abu = belum diketahui (belum dimuat / gagal menghubungi server) */
function svsPill() {
  const d = SVS.d, st = svsStatus();
  let kelas = '', tip = 'Status server: memeriksa…', label = 'memeriksa…';
  if (SVS.d) {
    if (!d.ada) { kelas = 'off'; tip = 'Server: belum pernah melapor'; label = 'belum melapor'; }
    else if (st.umur < 180) { kelas = 'on'; tip = 'Server online (laporan ' + svsDur(st.umur) + ' lalu)'; label = 'online'; }
    else { kelas = 'off'; tip = 'Server mati / tidak melapor (terakhir ' + svsDur(st.umur) + ' lalu)'; label = 'offline'; }
  } else if (SVS.err) { tip = 'Status server tidak bisa dimuat'; label = 'gagal memuat'; }
  SVS.kelas = kelas; SVS.label = label; SVS.tip = tip;
  // v318: tombol status pindah ke menu ☰ > Fitur > Pintasan (titik hijau = online, merah = mati, abu = belum diketahui)
  document.querySelectorAll('[data-sv]').forEach(a => {
    a.className = 'hmb-it hmb-sv' + (kelas ? ' ' + kelas : ''); a.title = tip;
    const t = a.querySelector('small'); if (t) t.textContent = label;
  });
}
function svsDraw() {
  svsPill();
  const box = document.getElementById('svsBox'); if (!box) return;
  if (SVS.err && !SVS.d) { box.innerHTML = `<p class="note">${esc(SVS.err)}</p>`; return; }
  const st = svsStatus(), d = (SVS.d && SVS.d.data) || {}, rw = (SVS.d && SVS.d.riwayat) || [];
  const ramP = d.ram_max_mb ? d.ram_mb / d.ram_max_mb * 100 : 0, dk = d.disk && d.disk.total_mb ? d.disk.used_mb / d.disk.total_mb * 100 : null;
  const prog = (d.program || []).map(p => `<li class="wa-q-${p.hidup ? 'selesai' : 'gagal'}"><span>${esc(p.n)}</span><em>${p.hidup ? 'jalan' : 'mati'}</em><small>${p.hidup ? (p.mb != null ? p.mb + ' MB · ' : '') + (p.sejak != null ? svsDur(p.sejak) : '') : ''}</small></li>`).join('');
  box.innerHTML = `
    <div class="${st.cls}" id="svsBadge"><i></i><span>${esc(st.t)}</span></div>
    <p class="hint" id="svsUmur">${st.umur == null ? '' : 'Laporan terakhir ' + svsDur(st.umur) + ' lalu · diperbarui tiap 1 menit'}</p>
    ${d.cpu == null ? '' : `<div class="card svs-card">
      <div class="pr-hd"><b>CPU</b><small>${d.cpu}% dari ${d.cores || '?'} vCPU</small></div>${svsBar(d.cpu, 70)}<div class="svs-g">${svsSpark(rw, 'c', 100)}</div>
      <div class="pr-hd"><b>RAM</b><small>${svsMb(d.ram_mb)} / ${svsMb(d.ram_max_mb || 0)} (${ramP.toFixed(0)}%)</small></div>${svsBar(ramP, 75)}<div class="svs-g">${svsSpark(rw, 'm', d.ram_max_mb)}</div>
      ${dk == null ? '' : `<div class="pr-hd"><b>Disk</b><small>${svsMb(d.disk.used_mb)} / ${svsMb(d.disk.total_mb)}</small></div>${svsBar(dk, 80)}`}
      <small class="tv-meta">Beban rata-rata ${(d.load || []).join(' · ')} · peluncur aktif ${svsDur(d.uptime_peluncur || 0)} · host ${svsDur(d.uptime_host || 0)} · Node ${esc(d.node || '?')} · keepalive level ${d.keepalive != null ? d.keepalive : '?'}</small>
    </div>`}
    ${prog ? `<h2>Program di panel</h2><ul class="wa-q">${prog}</ul>` : ''}`;
}
async function svsLoad() {
  try {
    const r = await rpc('panel_status_get', {});
    SVS.d = r; SVS.at = Date.now(); SVS.err = '';
  } catch (e) {
    const m = String((e && e.message) || e);
    SVS.err = /PGRST202|404|Could not find/.test(m) ? 'Fungsi panel_status_get belum ada. Owner: jalankan server-status-v304.sql di Supabase > SQL Editor.' : 'Gagal memuat status: ' + m;
  }
  svsDraw();
}
/* pemeriksaan latar belakang untuk tombol header: tiap 60 detik (dan saat tab kembali terlihat), di semua halaman */
async function svsPoll() {
  if (document.hidden) return;
  try { SVS.d = await rpc('panel_status_get', {}); SVS.at = Date.now(); SVS.err = ''; } catch (e) { if (!SVS.d) SVS.err = String((e && e.message) || e); }
  svsPill();
}
setTimeout(svsPoll, 1500); setInterval(svsPoll, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) svsPoll(); });
setInterval(svsPill, 15000);
function svsJalan() {
  clearTimeout(SVS.tm); clearInterval(SVS.tick);
  const aktif = () => location.hash === '#statusserver' && document.getElementById('svsBox');
  const loop = async () => { if (!aktif()) return; if (!document.hidden) await svsLoad(); SVS.tm = setTimeout(loop, 20000); };
  SVS.tick = setInterval(() => { if (!aktif()) { clearInterval(SVS.tick); return; } const st = svsStatus(), b = document.getElementById('svsBadge'), u = document.getElementById('svsUmur'); if (b) { b.className = st.cls; const s = b.querySelector('span'); if (s) s.textContent = st.t; } if (u && st.umur != null) u.textContent = 'Laporan terakhir ' + svsDur(st.umur) + ' lalu · diperbarui tiap 1 menit'; }, 1000);
  loop();
}
function viewStatusServer() {
  document.title = 'Status Server';
  app.innerHTML = `<a class="back" href="#">Menu utama</a>
    <h1>Status Server</h1>
    <p class="hint">Kondisi VPS / panel tempat bot berjalan. Peluncur panel melapor tiap 1 menit; halaman ini ikut memperbarui diri otomatis.</p>
    <div id="svsBox"><p class="note">Memuat…</p></div>
    <button type="button" class="btn" id="svsRef">Muat ulang sekarang</button>
    <style>.svs-bar{height:8px;border-radius:6px;background:rgba(127,127,127,.25);overflow:hidden;margin:4px 0 6px}.svs-bar i{display:block;height:100%;transition:width .4s}.svs-g{height:46px;margin:0 0 10px;color:var(--ac,#7c5cff)}.svs-spark{width:100%;height:46px;display:block}.svs-card .pr-hd{margin-top:8px}</style>`;
  document.getElementById('svsRef').onclick = svsLoad;
  if (SVS.d) svsDraw();
  svsJalan();
}
