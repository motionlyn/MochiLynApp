/* PRESET & XML (v134): menu Home "Preset & Xml", halaman #preset. Butuh preset-setup.sql.
   Daftar preset Alight Motion: video YouTube, Preset 5MB+, Preset 5MB- (compress), Xml (Drive), Audio (Drive), video TikTok.
   Semua orang (termasuk tamu) bisa melihat; Owner menambah / mengubah / menghapus lewat Panel Owner di halaman ini.
   v181: kolom Preview (kolom "yt" di tabel) menerima link YouTube, CDN Zass (cdn.zass.in), atau link CDN lain (video langsung .mp4 / .webm / .mov, gambar, Google Drive, Vimeo, TikTok, Instagram, Streamable).
   v182: Thumbnail (foto sampul) opsional: tempel link foto ATAU upload foto ke CDN Zass. Thumbnail disimpan DI DALAM kolom "yt" sebagai "<link preview>#thumb=<link foto>"
         (fragmen URL tidak mengubah file yang dituju), jadi TIDAK perlu SQL baru. Dengan thumbnail, preview tampil sebagai foto + tombol ▶ dan baru dimuat saat diketuk.
   Upload video (maks 30 MB) dan foto thumbnail lewat Edge Function preset-upload (khusus Owner). v197: keduanya ke CDN Zass (cdn.zass.in); dulu video ke Catbox dan foto ke CDN Yonz.
   v198: tombol "Play / Refresh" sekarang SELALU langsung memutar (dulu untuk video tanpa thumbnail hanya memuat ulang dalam keadaan berhenti).
   v199: pilih foto thumbnail -> tampil preview + tombol "Upload ke CDN Zass" / "Batal" (tidak lagi langsung terunggah).
   v200: pilih video -> tampil preview (bisa diputar) + tombol "Upload ke CDN Zass" / "Batal", sama seperti foto thumbnail.
   v186: tombol di bawah preview: "Buka di YouTube" / "Buka di Vimeo" / "Refresh Preview" disatukan jadi satu tombol "Play / Refresh" (selalu memutar / memuat ulang di kartu, tidak membuka tab).
         Xml dan Audio masing-masing punya 2 link: Drive & Mediafire. Disimpan di kolom yang sama: "<link drive>#mf=<link mediafire>" (fragmen URL), jadi TIDAK perlu SQL baru; data lama (Drive saja) tetap aman.
   Memakai: app, esc, $, isOwner, rpc, cfg, getToken, tokenNow (app.js), konfirm / kabar (dialog.js). */
'use strict';

const PR = { list: null, q: '', edit: null, err: '', n: 8 };
const PR_LINK = [
  ['p_besar', '⬇', 'Preset 5MB+', 'Link Preset 5MB+'],
  ['p_kecil', '⬇', 'Preset 5MB− (compress)', 'Link Preset 5MB− (compress)'],
  ['xml', '📄', 'Xml', 'Xml', 1],       // 1 = dua link: Drive & Mediafire
  ['audio', '🎵', 'Audio', 'Audio', 1],
  ['tiktok', '🎶', 'Video TikTok', 'Link video TikTok']
];
const prUrl = u => { try { const x = new URL(String(u || '').trim()); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
const prYt = u => {
  try {
    const x = new URL(String(u || '').trim()); let id = '';
    if (x.hostname === 'youtu.be') id = x.pathname.slice(1);
    else if (/(^|\.)youtube\.com$/.test(x.hostname)) id = x.searchParams.get('v') || ((x.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/) || [])[2] || '');
    return /^[\w-]{6,20}$/.test(id) ? id : '';
  } catch (e) { return ''; }
};

/* nilai kolom "yt" = "<link preview>" atau "<link preview>#thumb=<link foto, di-encode>" */
function prSplit(raw) {
  raw = String(raw || '').trim(); const i = raw.indexOf('#thumb='); let url = raw, th = '';
  if (i >= 0) { url = raw.slice(0, i); try { th = prUrl(decodeURIComponent(raw.slice(i + 7))); } catch (e) { th = ''; } }
  return { url, thumb: th };
}
const prJoin = (url, th) => url && th ? url + '#thumb=' + encodeURIComponent(th) : (url || th || '');

/* v186: kolom xml / audio = "<link drive>" atau "<link drive>#mf=<link mediafire, di-encode>"; kalau hanya Mediafire, disimpan polos (link mediafire saja) dan dikenali dari alamatnya */
const PR_MF = /(^|\.)mediafire\.com$/;
function prDual(raw) {
  raw = String(raw || '').trim(); const i = raw.indexOf('#mf='); let main = raw, mf = '';
  if (i >= 0) { main = raw.slice(0, i); try { mf = prUrl(decodeURIComponent(raw.slice(i + 4))); } catch (e) { mf = ''; } }
  main = prUrl(main);
  if (main && !mf && PR_MF.test(new URL(main).hostname)) return { drive: '', mf: main };
  return { drive: main, mf };
}
const prJoinMf = (drive, mf) => drive && mf ? drive + '#mf=' + encodeURIComponent(mf) : (drive || mf || '');

/* jenis preview dari sebuah link: yt | drive | vimeo | tiktok | instagram | streamable (iframe) | img | vid (video langsung / CDN Zass / tidak dikenal -> coba video, lalu gambar) */
const PR_VID_EXT = /\.(mp4|m4v|webm|mov|ogv|ogg|mkv)$/i, PR_IMG_EXT = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;
function prKind(u) {
  const yid = prYt(u); if (yid) return { k: 'yt', url: prUrl(u), emb: 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(yid) + '?rel=0&playsinline=1', id: yid };
  const url = prUrl(u); if (!url) return null;
  let x; try { x = new URL(url); } catch (e) { return null; }
  const h = x.hostname.replace(/^www\./, ''), m = (r, s) => (s || x.pathname).match(r);
  if (h === 'drive.google.com' || h === 'docs.google.com' || h === 'drive.usercontent.google.com') {
    const d = m(/\/d\/([\w-]{10,})/) || [null, x.searchParams.get('id') || ''];
    if (/^[\w-]{10,}$/.test(d[1] || '')) return { k: 'drive', url, emb: 'https://drive.google.com/file/d/' + d[1] + '/preview' };
  }
  if (h === 'vimeo.com' || h === 'player.vimeo.com') { const v = m(/(\d{5,})/); if (v) return { k: 'vimeo', url, emb: 'https://player.vimeo.com/video/' + v[1] }; }
  if (h === 'tiktok.com' || h.endsWith('.tiktok.com')) { const v = m(/\/video\/(\d{6,})/); if (v) return { k: 'tiktok', url, emb: 'https://www.tiktok.com/embed/v2/' + v[1], tall: 1 }; }
  if (h === 'instagram.com') { const v = m(/\/(reel|reels|p|tv)\/([\w-]{5,})/); if (v) return { k: 'instagram', url, emb: 'https://www.instagram.com/' + (v[1] === 'reels' ? 'reel' : v[1]) + '/' + v[2] + '/embed', tall: 1 }; }
  if (h === 'streamable.com') { const v = m(/\/(?:e\/)?([a-z0-9]{4,})$/i); if (v) return { k: 'streamable', url, emb: 'https://streamable.com/e/' + v[1] }; }
  if (PR_IMG_EXT.test(x.pathname)) return { k: 'img', url };
  return { k: 'vid', url };
}
const prHost = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

function prPreview(raw) {
  const { url, thumb } = prSplit(raw), k = prKind(url || thumb); if (!k) return { html: '', link: '' };
  const cover = th => `<img src="${esc(th)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-thumb="1"><button type="button" class="pr-play" aria-label="Putar preview">▶</button>`;
  const wrap = (cls, src, th, inner) => `<div class="pr-vid${cls ? ' ' + cls : ''}${k.tall ? ' pr-tall' : ''}" data-k="${k.k}" data-src="${esc(src)}"${th ? ` data-th="${esc(th)}"` : ''}>${inner}</div>`;
  let html;   // kelas "ld" = sedang memuat (latar pink + putaran), "rdy" = siap
  if (k.k === 'img') html = wrap('on pr-med ld', k.url, '', `<img src="${esc(k.url)}" alt="Preview preset" loading="lazy" referrerpolicy="no-referrer">`);
  else if (k.k === 'vid') html = thumb ? wrap('', k.url, thumb, cover(thumb)) : wrap('on pr-med ld', k.url, '', `<video src="${esc(k.url)}#t=0.1" controls playsinline preload="metadata"></video>`);
  else if (thumb) html = wrap('', k.k === 'yt' ? k.emb + '&autoplay=1' : k.emb, thumb, cover(thumb));
  else if (k.k === 'yt') html = wrap('', k.emb + '&autoplay=1', 'https://i.ytimg.com/vi/' + k.id + '/hqdefault.jpg', cover('https://i.ytimg.com/vi/' + k.id + '/hqdefault.jpg'));
  else html = wrap('on ld', k.emb, '', `<iframe src="${esc(k.emb)}" title="Preview preset" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`);
  return { html, link: k.url || (url ? prUrl(url) : '') };
}

/* ---- status memuat: latar pink (atau thumbnail) + putaran sampai video / iframe / foto siap ---- */
function prReady(box) {
  if (!box) return; clearTimeout(box._wd);
  box.classList.add('rdy'); box.classList.remove('ld'); box.querySelectorAll('.pr-ph').forEach(i => i.remove());
}
function prWatch(box) {
  clearTimeout(box._wd); if (!box || !box.classList.contains('ld')) return;
  const v = box.querySelector('video'), im = box.querySelector('img:not(.pr-ph)');
  if (v && v.readyState >= 2) return prReady(box);
  if (!v && im && im.complete && im.naturalWidth) return prReady(box);
  box._wd = setTimeout(() => {   // macet 12 dtk: video dianggap gagal (dicoba ulang), iframe / foto dianggap selesai
    if (!box.isConnected || box.classList.contains('rdy')) return;
    if (box.querySelector('video')) prVidErr(box, 2); else prReady(box);
  }, 12000);
}
/* CDN kadang menolak satu permintaan lalu menerima berikutnya: coba ulang sampai 3x (ke-2 & ke-3 dengan penanda unik, ke-3 tanpa #t) */
const PR_RETRY = 3;
function prVidErr(box, code) {
  clearTimeout(box._wd); const v = box.querySelector('video'), n = +box.dataset.try || 0;
  if (code) box.dataset.code = code;
  if (v && n < PR_RETRY) {
    box.dataset.try = n + 1;
    setTimeout(() => {
      if (!box.isConnected || !box.contains(v) || box.classList.contains('rdy')) return;
      const base = box.dataset.src, bust = base + (base.includes('?') ? '&' : '?') + '_r=' + Date.now();
      v.src = n === 0 ? base + '#t=0.1' : n === 1 ? bust + '#t=0.1' : bust; v.load(); prWatch(box);
    }, 700 * (n + 1));
    return;
  }
  if (!box.dataset.th && !box.dataset.img) {   // mungkin ternyata gambar
    box.dataset.img = '1'; box.classList.add('ld'); box.classList.remove('rdy');
    box.innerHTML = `<img src="${esc(box.dataset.src)}" alt="Preview preset" referrerpolicy="no-referrer">`; prWatch(box); return;
  }
  prFail(box, code);
}

/* ketuk ▶ pada thumbnail: thumbnail tetap tampil sebagai latar sambil pemutar dimuat */
const prAuto = (k, src) => (k === 'vimeo' || k === 'streamable') && !/[?&]autoplay=/.test(src) ? src + (src.includes('?') ? '&' : '?') + 'autoplay=1' : src;
function prPlay(box) {
  const k = box.dataset.k, src = prAuto(box.dataset.k, box.dataset.src), th = box.dataset.th; box.dataset.try = 0;
  box.classList.add('on', 'ld'); box.classList.remove('rdy');
  const ph = th ? `<img class="pr-ph" src="${esc(th)}" alt="" referrerpolicy="no-referrer" data-thumb="1">` : '';
  if (k === 'vid') {
    box.classList.add('pr-med'); box.innerHTML = ph + `<video src="${esc(src)}" controls autoplay playsinline preload="auto"></video>`;
    const v = box.querySelector('video'), pp = v && v.play ? v.play() : null;   // v197+: paksa putar; kalau browser menolak suara otomatis, putar tanpa suara (suara bisa dinyalakan dari kontrol)
    if (pp && pp.catch) pp.catch(er => { if (er && er.name === 'NotAllowedError' && v.isConnected) { v.muted = true; const q = v.play(); if (q && q.catch) q.catch(() => {}); } });
  }
  else box.innerHTML = ph + `<iframe src="${esc(src)}" title="Preview preset" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  prWatch(box);
}
/* preview gagal: tampilkan thumbnail (kalau ada) + penjelasan */
const PR_ERR_KODE = { 1: 'dibatalkan', 2: 'jaringan lambat / terputus', 3: 'video rusak / codec tidak didukung', 4: 'link bukan file video atau format tidak didukung' };
function prFail(box, code) {
  code = code || +box.dataset.code || 0; clearTimeout(box._wd);
  const th = box.dataset.th, h = prHost(box.dataset.src || '');
  box.classList.remove('on', 'pr-med', 'ld', 'rdy'); box.classList.add('pr-fail'); if (th) box.classList.add('pr-fth');
  box.innerHTML = (th ? `<img src="${esc(th)}" alt="" referrerpolicy="no-referrer" data-thumb="1">` : '')
    + `<p class="pr-failt">Preview tidak bisa diputar di sini (sudah dicoba ${PR_RETRY + 1}×)${h ? ' (' + esc(h) + (code ? ': ' + (PR_ERR_KODE[code] || 'kode ' + code) : '') + ')' : ''}. Tekan “Play / Refresh” untuk mencoba lagi, atau <a href="${esc(box.dataset.src || '#')}" target="_blank" rel="noopener noreferrer">buka di tab baru</a>.</p>`;
}
document.addEventListener('error', e => {
  const t = e.target; if (!t || !t.closest || !t.matches) return;
  const box = t.closest('.pr-vid'); if (!box) return;
  if (t.matches('img[data-thumb]')) { t.remove(); return; }   // foto sampul rusak: biarkan latar pink + tombol ▶
  if (t.tagName === 'VIDEO') return prVidErr(box, t.error && t.error.code);
  if (t.tagName === 'IMG' && box.classList.contains('pr-med')) prFail(box);
}, true);
['loadeddata', 'loadedmetadata', 'canplay', 'playing'].forEach(ev => document.addEventListener(ev, e => {
  const t = e.target; if (!t || t.tagName !== 'VIDEO' || !t.closest) return;
  const b = t.closest('.pr-vid'); if (!b || !b.classList.contains('ld')) return;
  if (b.dataset.th && ev !== 'playing' && ev !== 'loadeddata') return;   // dengan thumbnail: tunggu frame siap supaya tidak ada layar hitam
  prReady(b);
}, true));
document.addEventListener('load', e => {
  const t = e.target; if (!t || !t.closest || !(t.tagName === 'IFRAME' || t.tagName === 'IMG')) return;
  if (t.classList.contains('pr-ph') || t.dataset.thumb) return;
  const b = t.closest('.pr-vid'); if (b && b.classList.contains('ld')) prReady(b);
}, true);

/* v241/v244: tombol link (Preset 5MB+, 5MB−, Xml, Audio, TikTok): DIKETUK = buka link (seperti biasa); DITAHAN 5 DETIK = link disalin ke clipboard (ada garis pengisi di dasar tombol). */
async function prCopy(u) {
  try { await navigator.clipboard.writeText(u); return true; }
  catch (e) {
    try { const t = document.createElement('textarea'); t.value = u; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0;left:0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return !!ok; } catch (e2) { return false; }
  }
}

/* tahan tombol link sebentar (± 0,45 detik, sampai HP bergetar) = salin link */
function prTahan(lst) {
  let h = null;
  const stop = () => { if (h) { clearTimeout(h.t); h.a.classList.remove('hold'); h = null; } };
  lst.addEventListener('pointerdown', e => {
    const a = e.target.closest('a[data-pl]'); if (!a || (e.pointerType === 'mouse' && e.button !== 0)) return;
    stop(); delete a.dataset.held; a.classList.add('hold');
    h = { a, x: e.clientX, y: e.clientY, t: setTimeout(async () => {
      if (!h || h.a !== a) return; h = null; a.classList.remove('hold'); a.dataset.held = '1'; setTimeout(() => { delete a.dataset.held; }, 1500);
      if (navigator.vibrate) { try { navigator.vibrate(45); } catch (er) { /* abaikan */ } }   // getar dulu (tanda sudah cukup lama ditahan)
      const ori = a.innerHTML, ok = await prCopy(a.href);
      a.innerHTML = ok ? '<i>✓</i>Link disalin' : '<i>⚠</i>Gagal menyalin';
      setTimeout(() => { if (a.isConnected) a.innerHTML = ori; }, 1800);
    }, 450) };
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => lst.addEventListener(n, stop, true));
  lst.addEventListener('pointermove', e => { if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 12) stop(); });
  lst.addEventListener('contextmenu', e => { if (e.target.closest('a[data-pl]')) e.preventDefault(); });   // menu "salin link" bawaan HP tidak muncul saat menahan
}

function prCard(x, i) {
  const pv = prPreview(x.yt), vid = pv.html;
  const ls = [];
  if (pv.link) ls.push(`<button type="button" class="pr-b yt" data-rf="${x.id}"><i>↻</i>Play / Refresh</button>`);   // semua jenis preview: satu tombol sama
  PR_LINK.forEach(([k, ic, lbl, , dual]) => {
    const btn = (u, t) => { if (u) ls.push(`<a class="pr-b" data-pl="1" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><i>${ic}</i>${esc(t)}</a>`); };
    if (dual) { const d = prDual(x[k]); btn(d.drive, lbl + ' (Drive)'); btn(d.mf, lbl + ' (Mediafire)'); } else btn(prUrl(x[k]), lbl);
  });
  const own = isOwner() ? `<span class="pr-own"><button type="button" class="mini" data-pe="${x.id}" aria-label="Ubah">✎</button><button type="button" class="mini danger" data-pd="${x.id}" aria-label="Hapus">🗑</button></span>` : '';
  return `<article class="card pr-card" style="--d:${Math.min(i, 8) * 40}ms">${vid}
    <div class="pr-hd"><span class="pr-no">${PR.list.length - PR.list.indexOf(x)}</span><b>${esc(x.versi)}</b>${own}</div>
    <div class="pr-links">${ls.join('') || '<span class="hint">Belum ada link.</span>'}</div></article>`;
}

const PR_UP_HINT = 'Maks 30 MB. Pilih video, cek preview-nya, lalu tekan Upload. Hasilnya otomatis mengisi kolom Preview di atas.';
const PR_TH_HINT = 'Pilih foto, cek preview-nya, lalu tekan Upload. Foto otomatis diperkecil (maks 1280 px). Dengan thumbnail, preview tampil sebagai foto + tombol ▶.';
function prForm(x) {
  const v = x || {}, sp = prSplit(v.yt);
  const fld = (id, lbl, val, ph, max) => `<label class="fld">${lbl}<input id="prf_${id}" maxlength="${max || 600}" value="${esc(val || '')}" placeholder="${esc(ph || '')}" autocomplete="off"></label>`;
  return `<details class="notice pr-form" open id="prFormBox"><summary><b>Panel Owner · ${x ? 'Ubah preset' : 'Tambah preset'}</b></summary>
    ${fld('versi', 'Versi Preset', v.versi, 'Prst 001 [proyek 81]', 80)}
    ${fld('yt', 'Preview (tempel link YouTube / CDN Zass / CDN lain)', sp.url, 'https://youtu.be/… atau https://cdn.zass.in/…', 500)}
    <div class="pr-up"><label class="mini pr-upb">📤 Pilih video preview<input type="file" id="prUpF" accept="video/*" hidden></label><span class="hint" id="prUpSt">${PR_UP_HINT}</span>
      <div class="pr-pv" id="prUpPv" hidden><video id="prUpPvVid" class="pr-pvvid" controls playsinline preload="metadata"></video><div class="row"><button type="button" class="btn" id="prUpGo">⬆ Upload ke CDN Zass</button><button type="button" class="mini" id="prUpNo">Batal</button></div></div>
      <div class="pr-prog" id="prUpBar" hidden><i></i></div></div>
    ${fld('thumb', 'Thumbnail / foto sampul (opsional, tempel link foto)', sp.thumb, 'https://… (jpg / png / webp) atau upload di bawah', 300)}
    <div class="pr-up"><label class="mini pr-upb">🖼 Pilih foto thumbnail<input type="file" id="prThF" accept="image/*" hidden></label><span class="hint" id="prThSt">${PR_TH_HINT}</span>
      <div class="pr-pv" id="prThPv" hidden><img id="prThPvImg" class="pr-thimg" alt="Preview foto yang dipilih"><div class="row"><button type="button" class="btn" id="prThGo">⬆ Upload ke CDN Zass</button><button type="button" class="mini" id="prThNo">Batal</button></div></div>
      <img id="prThImg" class="pr-thimg" alt="" ${sp.thumb ? `src="${esc(sp.thumb)}"` : 'hidden'} referrerpolicy="no-referrer"></div>
    ${PR_LINK.map(([k, , , lbl, dual]) => {
      if (!dual) return fld(k, lbl, v[k], 'https://…');
      const d = prDual(v[k]);
      return fld(k, 'Link ' + lbl + ' via Google Drive', d.drive, 'https://drive.google.com/…') + fld(k + '_mf', 'Link ' + lbl + ' via Mediafire', d.mf, 'https://www.mediafire.com/…');
    }).join('')}
    <div class="row"><button type="button" class="btn" id="prSave">${x ? '✔ Simpan perubahan' : '＋ Simpan preset'}</button>${x ? '<button type="button" class="mini" id="prCancel">Batal</button>' : ''}</div>
    <p class="err" id="prErr" role="alert"></p></details>`;
}

function prDraw() {
  const box = document.getElementById('prList'); if (!box) return;
  if (!PR.list) { box.innerHTML = '<p class="hint">Memuat…</p>'; return; }
  const q = PR.q.trim().toLowerCase();
  const ls = PR.list.filter(x => !q || x.versi.toLowerCase().includes(q));
  const c = document.getElementById('prCount'); if (c) c.textContent = PR.list.length ? `${ls.length} dari ${PR.list.length}` : '';
  const show = ls.slice(0, PR.n);
  box.innerHTML = show.length
    ? show.map(prCard).join('') + (ls.length > show.length ? `<button type="button" class="btn ghost pr-more" id="prMore">Tampilkan lebih banyak (${ls.length - show.length})</button>` : '')
    : `<p class="hint">${PR.list.length ? 'Tidak ada yang cocok.' : (PR.err || 'Belum ada preset.')}</p>`;
  box.querySelectorAll('.pr-vid.ld').forEach(prWatch);
}

async function prLoad() {
  try { const r = await rpc('preset_list', {}); PR.list = Array.isArray(r) ? r : []; PR.err = ''; }
  catch (e) { PR.list = []; PR.err = 'Gagal memuat. Pastikan preset-setup.sql sudah dijalankan di Supabase.'; }
  prDraw();
}

/* ---------- upload (Owner): video & foto -> preset-upload (CDN Zass) ---------- */
const PR_UP_ERR = { file_terlalu_besar: 'File terlalu besar.', bukan_video: 'File harus berupa video.', bukan_gambar: 'File harus gambar JPG / PNG / WebP / GIF.', file_kosong: 'File kosong.',
  zass_gagal: 'CDN Zass menolak file / sedang gangguan. Coba lagi beberapa saat.', zass_url: 'CDN Zass menerima, tapi alamat file tidak terbaca.', sesi_habis: 'Sesi Owner habis. Masuk lagi.', bukan_owner: 'Khusus Owner. Masuk sebagai Owner dulu.',
  
  belum_aktif: 'Fitur belum aktif di Supabase.', database_gagal: 'Database bermasalah. Coba lagi.', server_gagal: 'Fungsi upload bermasalah.',
  penyimpanan_gagal: 'Server penyimpanan Reels bermasalah. Owner: cek ⚙ Reels.', penyimpanan_kosong: 'Mode "Server sendiri" di ⚙ Reels belum diisi.', batas_unggah: 'Batas unggahan per jam tercapai. Coba lagi nanti.' };
async function prSend(fn, file, name, onProg) {
  const h = {}; try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ }
  const fd = new FormData(); fd.append('token', (typeof tokenNow === 'function' ? tokenNow() : '') || ''); fd.append('file', file, name);
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open('POST', (cfg.SUPABASE_URL || '') + '/functions/v1/' + fn); x.setRequestHeader('apikey', cfg.SUPABASE_ANON_KEY);
    Object.keys(h).forEach(k => x.setRequestHeader(k, h[k]));
    x.upload.onprogress = e => { if (e.lengthComputable) onProg(e.loaded / e.total); };
    x.onload = () => {
      if (x.status === 404) return no(new Error('Fungsi ' + fn + ' belum dipasang di Supabase.'));
      if (x.status === 401 || x.status === 403) return no(new Error('Fungsi ' + fn + ' menolak: matikan "Enforce JWT Verification" di pengaturan fungsinya.'));
      let r = null; try { r = JSON.parse(x.responseText); } catch (e) { /* abaikan */ }
      if (!r) return no(new Error('Balasan server tidak dikenal (HTTP ' + x.status + ').'));
      if (r.error) return no(new Error((PR_UP_ERR[r.error] || 'Upload gagal.') + (r.detail ? ' (' + String(r.detail).slice(0, 80) + ')' : '')));
      if (!r.url) return no(new Error('Balasan server tidak berisi alamat file.'));
      ok(r);
    };
    x.onerror = () => no(new Error('Koneksi terputus saat upload. Coba lagi.'));
    x.send(fd);
  });
}
/* v200: memilih video TIDAK langsung mengunggah. Video tampil sebagai preview (bisa diputar) + tombol "Upload ke CDN Zass" / "Batal". */
let prUpPending = null;   // { file, url } video terpilih yang belum diunggah
function prUpClear() {
  if (prUpPending) { URL.revokeObjectURL(prUpPending.url); prUpPending = null; }
  const pv = document.getElementById('prUpPv'); if (pv) pv.hidden = true;
  const v = document.getElementById('prUpPvVid'); if (v) { try { v.pause(); } catch (e) { /* abaikan */ } v.removeAttribute('src'); try { v.load(); } catch (e) { /* abaikan */ } }
  const bar = document.getElementById('prUpBar'); if (bar) bar.hidden = true;
}
function prPickVideo(inp) {
  const f = inp.files && inp.files[0]; inp.value = ''; const st = document.getElementById('prUpSt'); if (!f || !st) return;
  if (!/^video\//.test(f.type)) { st.textContent = 'File harus berupa video.'; return; }
  if (f.size > 30 * 1024 * 1024) { st.textContent = 'Video ' + (f.size / 1048576).toFixed(1) + ' MB, maksimal 30 MB. Kecilkan dulu atau tempel link CDN-nya.'; return; }
  prUpClear();
  const v = document.getElementById('prUpPvVid'), pv = document.getElementById('prUpPv'), go = document.getElementById('prUpGo'); if (!v || !pv) return;
  const url = URL.createObjectURL(f); prUpPending = { file: f, url };
  v.src = url; pv.hidden = false; if (go) { go.disabled = false; go.textContent = '⬆ Upload ke CDN Zass'; }
  st.textContent = 'Video siap (' + (f.size / 1048576).toFixed(1) + ' MB). Cek preview-nya, lalu tekan Upload.';
}
async function prUpload() {
  const st = document.getElementById('prUpSt'), bar = document.getElementById('prUpBar'), go = document.getElementById('prUpGo'); if (!st || !bar || !prUpPending) return;
  const f = prUpPending.file, say = t => { st.textContent = t; };
  if (go) { go.disabled = true; go.textContent = 'Mengunggah…'; }
  bar.hidden = false; const fill = bar.firstElementChild; fill.style.width = '0%'; say('Mengunggah ke CDN Zass…');
  try {
    const j = await prSend('preset-upload', f, 'preview.' + (/webm/.test(f.type) ? 'webm' : /quicktime/.test(f.type) ? 'mov' : 'mp4'), p => { fill.style.width = Math.round(p * 100) + '%'; if (p >= 1) say('Diproses CDN Zass…'); });
    const yt = document.getElementById('prf_yt'); if (yt) yt.value = j.url;
    prUpClear(); say('Selesai ✓ Link CDN Zass sudah masuk ke kolom Preview. Tekan Simpan.');
  } catch (e) {   // preview tetap ada supaya bisa langsung dicoba lagi
    bar.hidden = true; say(e.message || 'Upload gagal.'); if (go) { go.disabled = false; go.textContent = '⬆ Coba upload lagi'; }
  }
}
function prShrink(file, side) {   // foto -> JPEG maks 1280 px (hemat kuota, aman di bawah batas 10 MB)
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const r = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? ok(b) : no(new Error('Foto tidak bisa dibaca.')), 'image/jpeg', 0.88);
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('Foto tidak bisa dibaca.')); };
    img.src = u;
  });
}
/* v199: memilih foto TIDAK langsung mengunggah. Foto diperkecil dulu, tampil sebagai preview + tombol "Upload ke CDN Zass" / "Batal". */
let prThPending = null;   // { blob, url } foto terpilih yang belum diunggah
function prThClear() {
  if (prThPending) { URL.revokeObjectURL(prThPending.url); prThPending = null; }
  const pv = document.getElementById('prThPv'); if (pv) pv.hidden = true;
  const im = document.getElementById('prThPvImg'); if (im) im.removeAttribute('src');
}
async function prPickThumb(inp) {
  const f = inp.files && inp.files[0]; inp.value = ''; const st = document.getElementById('prThSt'); if (!f || !st) return;
  if (!/^image\//.test(f.type)) { st.textContent = 'File harus berupa foto.'; return; }
  prThClear(); st.textContent = 'Menyiapkan foto…';
  try {
    const b = await prShrink(f, 1280), url = URL.createObjectURL(b); prThPending = { blob: b, url };
    const im = document.getElementById('prThPvImg'), pv = document.getElementById('prThPv'), go = document.getElementById('prThGo');
    if (!im || !pv) { URL.revokeObjectURL(url); prThPending = null; return; }
    im.src = url; pv.hidden = false; if (go) { go.disabled = false; go.textContent = '⬆ Upload ke CDN Zass'; }
    st.textContent = 'Foto siap (' + (b.size / 1048576).toFixed(2) + ' MB). Cek preview-nya, lalu tekan Upload.';
  } catch (e) { st.textContent = e.message || 'Foto tidak bisa dibaca.'; }
}
async function prUploadThumb() {
  const st = document.getElementById('prThSt'), go = document.getElementById('prThGo'); if (!st || !prThPending) return;
  const b = prThPending.blob; if (go) { go.disabled = true; go.textContent = 'Mengunggah…'; }
  st.textContent = 'Mengunggah ke CDN Zass…';
  try {
    const j = await prSend('preset-upload', b, 'thumb.jpg', p => { st.textContent = p >= 1 ? 'Diproses CDN Zass…' : 'Mengunggah ke CDN Zass… ' + Math.round(p * 100) + '%'; });
    const t = document.getElementById('prf_thumb'); if (t) t.value = j.url; prThShow(); prThClear();
    st.textContent = 'Selesai ✓ Link foto sudah masuk ke kolom Thumbnail. Tekan Simpan.';
  } catch (e) {   // preview tetap ada supaya bisa langsung dicoba lagi
    st.textContent = e.message || 'Upload gagal.'; if (go) { go.disabled = false; go.textContent = '⬆ Coba upload lagi'; }
  }
}
function prThShow() {
  const i = document.getElementById('prThImg'), t = document.getElementById('prf_thumb'); if (!i || !t) return;
  const u = prUrl(t.value); if (u) { i.src = u; i.hidden = false; } else { i.removeAttribute('src'); i.hidden = true; }
}

function prMountForm() {
  const h = document.getElementById('prFormWrap'); if (!h) return;
  prThClear(); prUpClear(); h.innerHTML = isOwner() ? prForm(PR.edit) : '';
  const sv = document.getElementById('prSave'); if (!sv) return;
  const cn = document.getElementById('prCancel'); if (cn) cn.onclick = () => { PR.edit = null; prMountForm(); };
  const upf = document.getElementById('prUpF'); if (upf) upf.onchange = () => prPickVideo(upf);
  const upGo = document.getElementById('prUpGo'); if (upGo) upGo.onclick = prUpload;
  const upNo = document.getElementById('prUpNo'); if (upNo) upNo.onclick = () => { prUpClear(); const st = document.getElementById('prUpSt'); if (st) st.textContent = PR_UP_HINT; };
  const thf = document.getElementById('prThF'); if (thf) thf.onchange = () => prPickThumb(thf);
  const thGo = document.getElementById('prThGo'); if (thGo) thGo.onclick = prUploadThumb;
  const thNo = document.getElementById('prThNo'); if (thNo) thNo.onclick = () => { prThClear(); const st = document.getElementById('prThSt'); if (st) st.textContent = PR_TH_HINT; };
  const thi = document.getElementById('prf_thumb'); if (thi) thi.onchange = prThShow;
  const thImg = document.getElementById('prThImg'); if (thImg) thImg.onerror = () => { thImg.hidden = true; };
  sv.onclick = async () => {
    const g = id => (document.getElementById('prf_' + id)?.value || '').trim();
    const err = document.getElementById('prErr'); err.textContent = '';
    const d = { versi: g('versi'), yt: '' };
    let bad = '';
    PR_LINK.forEach(([k, , , lbl, dual]) => {
      if (!dual) { d[k] = g(k); return; }
      const dr = g(k), mf = g(k + '_mf');
      if ((dr && !prUrl(dr)) || (mf && !prUrl(mf))) bad = bad || 'Link harus diawali https://';
      d[k] = prJoinMf(prUrl(dr), prUrl(mf));
      if (d[k].length > 600) bad = bad || 'Link ' + lbl + ' (Drive + Mediafire) terlalu panjang (maks 600 huruf).';
    });
    if (!d.versi) { err.textContent = 'Versi Preset wajib diisi.'; return; }
    if (bad) { err.textContent = bad; return; }
    const pv = g('yt'), th = g('thumb');
    if (pv && !prUrl(pv)) { err.textContent = 'Link Preview harus diawali https://'; return; }
    if (th && !prUrl(th)) { err.textContent = 'Link Thumbnail harus diawali https://'; return; }
    d.yt = prJoin(pv ? prUrl(pv) : '', th ? prUrl(th) : '');
    if (d.yt.length > 600) { err.textContent = 'Link Preview + Thumbnail terlalu panjang (maks 600 huruf).'; return; }
    for (const k of PR_LINK.map(a => a[0])) if (d[k] && !prUrl(d[k])) { err.textContent = 'Link harus diawali https://'; return; }
    const lbl = sv.textContent; sv.disabled = true; sv.textContent = 'Menyimpan…';
    try {
      const r = await rpc('preset_simpan', { p_id: PR.edit ? PR.edit.id : null, p_data: d });
      if (r && r.error) { err.textContent = r.error === 'bukan_owner' ? 'Khusus Owner.' : 'Gagal: ' + r.error; sv.disabled = false; sv.textContent = lbl; return; }
      PR.edit = null; prMountForm(); await prLoad(); kabar('Preset tersimpan ✓');
    } catch (e) { err.textContent = 'Gagal menyimpan: ' + (e && e.message ? e.message : e); sv.disabled = false; sv.textContent = lbl; }
  };
}

function viewPreset() {
  document.title = 'Preset & Xml';
  app.innerHTML = `<a class="back" href="#">Menu utama</a>
    <h1>Preset &amp; Xml</h1>
    <p class="hint">Preset &amp; Xml Alight Motion lengkap: video, preset, xml, audio, dan sound TikTok. Gratis, tanpa login.</p>
    <div id="prFormWrap"></div>
    <div class="pr-bar"><input id="prQ" type="search" placeholder="Cari versi preset…" value="${esc(PR.q)}" autocomplete="off"><small id="prCount"></small></div>
    <p class="hint pr-tahan">Tips: tap tombol link untuk membuka, <b>tahan sebentar sampai bergetar</b> untuk menyalin link.</p>
    <div id="prList" class="pr-list"></div>`;
  prMountForm();
  document.getElementById('prQ').oninput = e => { PR.q = e.target.value; PR.n = 8; prDraw(); };
  prTahan(document.getElementById('prList'));
  document.getElementById('prList').onclick = async e => {
    if (e.target.closest('#prMore')) { PR.n += 8; prDraw(); return; }
    const pl0 = e.target.closest('a[data-pl]');
    if (pl0 && pl0.dataset.held) { e.preventDefault(); return; }   // habis ditahan (link sudah disalin): lepas jari tidak ikut membuka link
    const rf = e.target.closest('button[data-rf]');
    if (rf) {   // Play / Refresh: gambar ulang pratinjau kartu ini dari data tersimpan, lalu langsung diputar (pemutar / foto dimuat lagi)
      const x = (PR.list || []).find(y => String(y.id) === rf.dataset.rf), box = rf.closest('.pr-card')?.querySelector('.pr-vid');
      if (x && box) { const h = prPreview(x.yt).html; if (h) { clearTimeout(box._wd); box.outerHTML = h; const nb = rf.closest('.pr-card')?.querySelector('.pr-vid'); if (nb) { if (nb.dataset.k && nb.dataset.k !== 'img') prPlay(nb); else prWatch(nb); } rf.classList.add('pr-spin'); setTimeout(() => rf.classList.remove('pr-spin'), 600); } }
      return;
    }
    const pl = e.target.closest('.pr-vid');
    if (pl && pl.dataset.k && !pl.classList.contains('on') && !pl.classList.contains('pr-fail')) { prPlay(pl); return; }
    const ed = e.target.closest('button[data-pe]');
    if (ed) { PR.edit = (PR.list || []).find(x => String(x.id) === ed.dataset.pe) || null; prMountForm(); document.getElementById('prFormBox')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const dl = e.target.closest('button[data-pd]');
    if (dl) {
      const x = (PR.list || []).find(y => String(y.id) === dl.dataset.pd); if (!x) return;
      if (!(await konfirm(`Hapus preset "${x.versi}"?`))) return;
      try { const r = await rpc('preset_hapus', { p_id: x.id }); if (r && r.error) throw new Error(r.error); await prLoad(); }
      catch (er) { kabar('Gagal menghapus: ' + (er && er.message ? er.message : er)); }
    }
  };
  prDraw(); prLoad();
}
