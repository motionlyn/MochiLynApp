/* VIDEO / FOTO EFISIEN (v42): mengecilkan ukuran file tanpa mengubah resolusi dan FPS, memakai GPU + CPU perangkat sendiri, halaman #efisien.
   - FOTO: dikodekan ulang (WebP / AVIF / JPEG / PNG), tiap format dicari kualitas terkecil yang masih lolos ukuran mutu (PSNR terhadap piksel asli),
     lalu dipilih yang paling kecil. Mode "Tanpa kehilangan" hanya menerima hasil yang identik piksel demi piksel. Resolusi tidak diubah.
   - VIDEO: diputar real-time lalu direkam ulang dengan codec yang lebih efisien (VP9 / AV1 / H.264) pada bitrate lebih rendah.
     Frame asli ditangkap langsung dari pemutar (tanpa kanvas), jadi resolusi dan FPS sama dengan aslinya; suara ikut direkam.
   Tidak ada unggahan: semua diproses di browser. Memakai: app, esc, $ (app.js). */
'use strict';

const EF = { file: null, kind: '', url: '', w: 0, h: 0, dur: 0, busy: false, stop: null, outUrl: '', opt: { lv: 'mirip', fmt: 'auto', codec: 'vp9' } };
const EF_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const efGet = k => { try { return localStorage.getItem('mef:' + k); } catch (e) { return null; } };
const efSet = (k, v) => { try { localStorage.setItem('mef:' + k, v); } catch (e) { /* abaikan */ } };
const efErr = m => { const e = new Error(m); e.userMsg = m; return e; };
const efWait = ms => new Promise(r => setTimeout(r, ms));
const efMB = n => n >= 1048576 ? (n / 1048576).toFixed(n > 10485760 ? 1 : 2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const EF_LV = { lossless: { t: 'Tanpa kehilangan (identik piksel)', psnr: Infinity, vf: 0.9 }, mirip: { t: 'Hampir tanpa beda (disarankan)', psnr: 46, vf: 0.65 }, seimbang: { t: 'Seimbang', psnr: 42, vf: 0.5 }, kecil: { t: 'Sekecil mungkin', psnr: 38, vf: 0.35 } };

function viewEfisien() {
  document.title = 'Video/Foto Efisien';
  efCleanup(true);
  const lv = efGet('lv'), fm = efGet('fmt'), cd = efGet('codec');
  EF.opt = { lv: EF_LV[lv] ? lv : 'mirip', fmt: ['auto', 'webp', 'avif', 'jpeg', 'png'].includes(fm) ? fm : 'auto', codec: ['vp9', 'av1', 'h264'].includes(cd) ? cd : 'vp9' };
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Video/Foto Efisien</h1>
    <p class="hint">Kecilkan ukuran file <b>tanpa mengubah resolusi dan FPS</b>. Dikodekan ulang dengan cara yang lebih hemat dan hasilnya dipilih yang terkecil yang masih mirip aslinya. Semua diproses di perangkatmu, tidak diunggah ke mana pun.</p>
    <p class="hint"><b>⚠ Berat:</b> memakai GPU &amp; CPU kamu. Foto besar butuh RAM banyak dan banyak percobaan; video diproses real-time (lama proses = lama video) dan membuat perangkat panas / kipas kencang. Biarkan tab tetap terbuka dan terlihat.</p>
    <section class="notice up-box">
      <label class="fld">Pilih video / foto<input type="file" id="efFile" accept="image/*,video/*"></label>
      <div id="efInfo" class="hint"></div>
      <div class="up-row">
        <label class="fld">Tingkat penghematan<select id="efLv">${Object.keys(EF_LV).map(k => `<option value="${k}">${EF_LV[k].t}</option>`).join('')}</select></label>
        <label class="fld" id="efFmtG">Format foto<select id="efFmt"><option value="auto">Otomatis (pilih terkecil)</option><option value="webp">WebP</option><option value="avif">AVIF (kalau didukung)</option><option value="jpeg">JPEG</option><option value="png">PNG</option></select></label>
        <label class="fld" id="efCodG">Codec video<select id="efCod"><option value="vp9">VP9 / WebM (disarankan)</option><option value="av1">AV1 / WebM (paling kecil, paling berat)</option><option value="h264">H.264 / MP4 (paling kompatibel, lebih besar)</option></select></label>
      </div>
      <p class="hint" id="efNote"></p>
      <div class="up-row"><button type="button" class="btn" id="efGo" disabled>▶ Mulai kecilkan</button><button type="button" class="mini" id="efStop" hidden>■ Berhenti</button></div>
      <div id="efSt" class="note" aria-live="polite"></div>
      <div id="efRes"></div>
    </section>
    <section class="notice up-box"><h2>Riwayat Efisien</h2><div id="efHist"></div></section>`;
  $('#efLv').value = EF.opt.lv; $('#efFmt').value = EF.opt.fmt; $('#efCod').value = EF.opt.codec; $('#efFmtG').hidden = false; $('#efCodG').hidden = true;
  $('#efLv').onchange = e => { EF.opt.lv = e.target.value; efSet('lv', EF.opt.lv); efNote(); };
  $('#efFmt').onchange = e => { EF.opt.fmt = e.target.value; efSet('fmt', EF.opt.fmt); };
  $('#efCod').onchange = e => { EF.opt.codec = e.target.value; efSet('codec', EF.opt.codec); efNote(); };
  $('#efFile').onchange = e => efPick(e.target.files && e.target.files[0]);
  $('#efGo').onclick = efStart;
  $('#efStop').onclick = () => { if (EF.stop) EF.stop(); };
  efNote(); rwRender($('#efHist'), 'Efisien');
}
function efNote() {
  const e = $('#efNote'); if (!e) return;
  if (EF.kind === 'video') e.textContent = EF.opt.lv === 'lossless' ? 'Video tidak bisa 100% identik (codec video selalu mengorbankan sedikit data); level ini memakai bitrate tertinggi yang masih menghemat. Kalau file asli sudah H.265 / AV1 / VP9, hasilnya bisa tidak lebih kecil: aplikasi akan memberi tahu.' : 'Resolusi dan FPS sama dengan aslinya. Kalau file asli sudah sangat efisien (H.265 / AV1 / VP9), hasilnya bisa tidak lebih kecil atau kualitas turun: bandingkan hasilnya dengan aslinya.';
  else if (EF.kind === 'image') e.textContent = EF.opt.lv === 'lossless' ? 'Hanya hasil yang identik piksel demi piksel yang diterima.' : `Hasil harus mencapai kemiripan minimal ${EF_LV[EF.opt.lv].psnr} dB PSNR terhadap piksel asli. Info EXIF / metadata tidak ikut disimpan. GIF animasi hanya diambil frame pertama.`;
  else e.textContent = '';
}
async function efPick(f) {
  if (EF.busy) return;
  efCleanup(false); $('#efRes').innerHTML = ''; $('#efSt').textContent = ''; $('#efGo').disabled = true; $('#efInfo').textContent = '';
  if (!f) return;
  const kind = /^video\//.test(f.type) ? 'video' : /^image\//.test(f.type) ? 'image' : '';
  if (!kind) { $('#efSt').textContent = 'File harus foto atau video.'; return; }
  EF.file = f; EF.kind = kind; EF.url = URL.createObjectURL(f);
  try {
    if (kind === 'image') { const im = new Image(); im.src = EF.url; await im.decode(); EF.w = im.naturalWidth; EF.h = im.naturalHeight; }
    else {
      const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = EF.url;
      await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('x')); });
      EF.w = v.videoWidth; EF.h = v.videoHeight; EF.dur = v.duration || 0; v.removeAttribute('src'); v.load();
    }
  } catch (e) { EF.file = null; $('#efSt').textContent = 'File tidak bisa dibaca browser ini (format tidak didukung).'; return; }
  $('#efFmtG').hidden = kind !== 'image'; $('#efCodG').hidden = kind !== 'video';
  let t = `${EF.w}×${EF.h} · ${efMB(f.size)}`;
  if (kind === 'video') t += ` · ${Math.round(EF.dur)} dtk · bitrate asli ≈ ${(f.size * 8 / Math.max(EF.dur, 1) / 1e6).toFixed(1)} Mbps`;
  else if (EF.w * EF.h > 3e7) t += ' · ⚠ sangat besar, butuh RAM banyak';
  $('#efInfo').textContent = t; efNote(); $('#efGo').disabled = false;
}
function efCleanup(all) {
  if (EF.stop && EF.busy) { try { EF.stop(); } catch (e) { /* abaikan */ } }
  if (EF.outUrl) { URL.revokeObjectURL(EF.outUrl); EF.outUrl = ''; }
  if (EF.url) { URL.revokeObjectURL(EF.url); EF.url = ''; }
  if (all) EF.file = null;
}
window.addEventListener('hashchange', () => { if (location.hash !== '#efisien' && (EF.url || EF.outUrl || EF.busy)) efCleanup(true); });
const efSt = t => { const e = $('#efSt'); if (e) e.textContent = t; };
function efBusy(b) { EF.busy = b; const g = $('#efGo'), s = $('#efStop'), f = $('#efFile'); if (g) g.disabled = b || !EF.file; if (s) s.hidden = !b; if (f) f.disabled = b; }

async function efStart() {
  if (EF.busy || !EF.file) return;
  efBusy(true); $('#efRes').innerHTML = ''; if (EF.outUrl) { URL.revokeObjectURL(EF.outUrl); EF.outUrl = ''; }
  try {
    const r = EF.kind === 'image' ? await efImage() : await efVideo();
    if (!r) { efSt('Dihentikan.'); return; }
    EF.outUrl = URL.createObjectURL(r.blob);
    const o = EF.file.size, n = r.blob.size, pct = Math.round((1 - n / o) * 100);
    efSt(`Selesai. Asli ${efMB(o)} → hasil ${efMB(n)} (${pct > 0 ? 'hemat ' + pct + '%' : 'tidak lebih kecil'}). Resolusi ${EF.w}×${EF.h}${r.info ? ' · ' + r.info : ''}.` + (n >= o ? '\n⚠ Hasil tidak lebih kecil dari file asli (asli sudah efisien). Sebaiknya tetap pakai file asli.' : ''));
    const kode = rwKode();
    $('#efRes').innerHTML = (EF.kind === 'video' ? `<video class="up-out" controls playsinline src="${EF.outUrl}"></video>` : `<img class="up-out" alt="Hasil" src="${EF.outUrl}">`) +
      `<div class="up-row"><a class="btn" href="${EF.outUrl}" download="MochiLyn-Efisien-${kode}.${r.ext}">⬇ Unduh hasil (${efMB(n)})</a></div><div id="efSv" class="hint">Menyimpan ke riwayat…</div>`;
    const sv = await rwSimpan('Efisien', r.blob, r.ext, { info: `${EF.w}×${EF.h} · ${r.info || ''} · asli ${efMB(o)}` }, kode);
    const e2 = $('#efSv'); if (e2) { e2.textContent = sv.pesan; rwTawar(e2, sv.rec, 'Efisien', $('#efHist')); }
    rwRender($('#efHist'), 'Efisien');
  } catch (e) { efSt('⚠ ' + (e && e.userMsg ? e.userMsg : 'Gagal: ' + (e && e.message || e))); }
  finally { efBusy(false); }
}

/* ---------- FOTO ---------- */
function efPsnr(a, b) {
  let s = 0; const n = a.length;
  for (let i = 0; i < n; i++) { const d = a[i] - b[i]; s += d * d; }
  return s === 0 ? Infinity : 10 * Math.log10(65025 / (s / n));
}
async function efImage() {
  const o = EF.opt, lv = EF_LV[o.lv], w = EF.w, h = EF.h;
  if (w * h > (EF_IOS ? 16e6 : 120e6)) throw efErr('Foto terlalu besar untuk diproses di browser ini.');
  let bmp; try { bmp = await createImageBitmap(EF.file); } catch (e) { throw efErr('Foto tidak bisa didekode.'); }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); bmp.close && bmp.close();
  efSt('Membaca piksel asli…'); await efWait(10);
  const orig = x.getImageData(0, 0, w, h).data;
  let alpha = false; for (let i = 3; i < orig.length; i += 4) if (orig[i] < 255) { alpha = true; break; }
  const c2 = document.createElement('canvas'); c2.width = w; c2.height = h; const x2 = c2.getContext('2d', { willReadFrequently: true });
  const enc = (type, q) => new Promise(ok => c.toBlob(b => ok(b && b.type === type ? b : null), type, q));
  const nilai = async blob => { const bm = await createImageBitmap(blob); x2.clearRect(0, 0, w, h); x2.drawImage(bm, 0, 0); bm.close && bm.close(); return efPsnr(orig, x2.getImageData(0, 0, w, h).data); };
  let stop = false; EF.stop = () => { stop = true; };
  const T = { webp: 'image/webp', avif: 'image/avif', jpeg: 'image/jpeg', png: 'image/png' }, EXT = { webp: 'webp', avif: 'avif', jpeg: 'jpg', png: 'png' };
  const list = o.fmt === 'auto' ? ['webp', 'avif', 'jpeg', 'png'] : [o.fmt];
  let best = null, tried = 0;
  const cand = (fmt, blob, psnr, q) => { if (blob && (!best || blob.size < best.blob.size)) best = { fmt, blob, psnr, q }; };
  for (const f of list) {
    if (stop) return null;
    if (f === 'jpeg' && alpha) { if (o.fmt === 'jpeg') throw efErr('Foto ini punya transparansi; JPEG tidak mendukungnya.'); continue; }
    efSt(`Mencoba ${f.toUpperCase()}… (${++tried}/${list.length})`); await efWait(10);
    try {
      if (f === 'png') { const b = await enc(T.png); if (b) cand('png', b, Infinity, 1); continue; }
      if (lv.psnr === Infinity) { const b = await enc(T[f], 1); if (b && await nilai(b) === Infinity) cand(f, b, Infinity, 1); continue; }
      const top = await enc(T[f], 0.99); if (!top) continue;
      if (await nilai(top) < lv.psnr) continue;              // format ini tidak bisa mencapai mutu yang diminta
      let a = 0.3, bq = 0.99, okB = top, okP = null;
      for (let i = 0; i < 7; i++) {
        if (stop) return null;
        const m = (a + bq) / 2, b = await enc(T[f], m); if (!b) break;
        efSt(`Mencoba ${f.toUpperCase()} · kualitas ${Math.round(m * 100)} · ${efMB(b.size)}`); await efWait(0);
        const p = await nilai(b); if (p >= lv.psnr) { okB = b; okP = p; bq = m; } else a = m;
      }
      cand(f, okB, okP === null ? lv.psnr : okP, bq);
    } catch (e) { /* format tidak didukung browser ini: lewati */ }
  }
  EF.stop = null;
  if (!best) throw efErr(lv.psnr === Infinity ? 'Tidak ada format yang bisa menyimpan identik piksel di browser ini. Coba tingkat "Hampir tanpa beda".' : 'Tidak ada format yang mencapai mutu yang diminta. Coba tingkat yang lebih longgar.');
  c.width = c2.width = 1;
  return { blob: best.blob, ext: EXT[best.fmt], info: best.fmt.toUpperCase() + (best.psnr === Infinity ? ', identik piksel' : `, kemiripan ${best.psnr.toFixed(1)} dB`) };
}

/* ---------- VIDEO: tangkap frame asli dari pemutar, rekam ulang dengan codec efisien ---------- */
async function efVideo() {
  const o = EF.opt, lv = EF_LV[o.lv];
  if (typeof MediaRecorder === 'undefined') throw efErr('Browser ini tidak punya MediaRecorder.');
  const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = EF.url;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(efErr('Video tidak bisa diputar di browser ini.')); });
  let actx = null, adest = null;
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); const src = actx.createMediaElementSource(v); adest = actx.createMediaStreamDestination(); src.connect(adest); await actx.resume(); } catch (e) { adest = null; }
  const cap = v.captureStream || v.mozCaptureStream; if (!cap) throw efErr('Browser ini tidak bisa menangkap video (captureStream). Pakai Chrome / Edge / Firefox terbaru.');
  let vt = cap.call(v).getVideoTracks();
  if (!vt.length) { try { await v.play(); vt = cap.call(v).getVideoTracks(); v.pause(); v.currentTime = 0; await efWait(150); } catch (e) { /* lanjut */ } }
  if (!vt.length) throw efErr('Tidak ada jalur video yang bisa ditangkap.');
  const C = {
    vp9: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8,opus', 'video/webm'],
    av1: ['video/webm;codecs=av01,opus', 'video/webm;codecs=av1,opus', 'video/webm;codecs=av01', 'video/webm;codecs=vp9,opus', 'video/webm'],
    h264: ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
  }[o.codec];
  const mime = C.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || '';
  const eff = /av0?1/.test(mime) ? 0.75 : /vp[89]/.test(mime) ? 1 : 1.5;                // AV1 lebih hemat, H.264 kurang hemat
  const asli = EF.file.size * 8 / Math.max(EF.dur, 1), audioBps = 128000;
  const floor = EF.w * EF.h * 30 * 0.012;
  const bps = Math.round(Math.min(asli * 0.95, Math.max(floor, asli * Math.min(0.95, lv.vf * eff) - audioBps)));
  const ms = new MediaStream(vt.concat(adest ? adest.stream.getAudioTracks() : []));
  let rec; try { rec = new MediaRecorder(ms, Object.assign({ videoBitsPerSecond: bps, audioBitsPerSecond: audioBps }, mime ? { mimeType: mime } : {})); } catch (e) { throw efErr('Perekam video gagal dibuat: ' + (e.message || e)); }
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  return new Promise((resolve, reject) => {
    let done = false, t0 = 0, ui = 0;
    const finish = async (ok, err) => {
      if (done) return; done = true; clearInterval(ui); v.pause(); EF.stop = null;
      const st = new Promise(r => { rec.onstop = r; }); try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { /* abaikan */ } await st;
      try { actx && actx.close(); } catch (e) { /* abaikan */ }
      v.removeAttribute('src'); v.load();
      if (err) return reject(err); if (!ok) return resolve(null);
      const type = (rec.mimeType || mime || 'video/webm').split(';')[0], blob = new Blob(chunks, { type });
      if (blob.size < 1000) return reject(efErr('Perekaman menghasilkan file kosong. Coba codec lain.'));
      resolve({ blob, ext: /mp4/.test(type) ? 'mp4' : 'webm', info: (mime.match(/av0?1|vp9|vp8|avc1|h264/i) || ['codec bawaan'])[0].toUpperCase() + `, target ${(bps / 1e6).toFixed(1)} Mbps, FPS & resolusi sama` });
    };
    EF.stop = () => finish(false);
    v.onerror = () => finish(false, efErr('Video berhenti karena error saat diputar.'));
    v.onended = () => setTimeout(() => finish(true), 300);
    rec.start(1000);
    v.play().then(() => {
      t0 = performance.now();
      ui = setInterval(() => { const dur = v.duration || EF.dur || 1, kini = v.currentTime / dur; const sisa = kini > 0.02 ? (performance.now() - t0) / 1000 * (1 - kini) / kini : 0; efSt(`Merekam ulang real-time… ${Math.round(kini * 100)}%${sisa ? ' · sisa ±' + Math.ceil(sisa) + ' dtk' : ''} · target ${(bps / 1e6).toFixed(1)} Mbps${mime ? '' : ' (codec bawaan)'}`); }, 500);
    }).catch(() => finish(false, efErr('Browser menolak memutar video otomatis. Sentuh halaman lalu tekan Mulai lagi.')));
  });
}
