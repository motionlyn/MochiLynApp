/* DIALOG KUSTOM (v131): pengganti confirm() / alert() bawaan browser ("situs ... menyatakan").
   konfirm(pesan, {judul, ya, tidak, bahaya})  -> Promise<boolean>   (dipakai dengan: if (!(await konfirm('Hapus ...?'))) return;)
   kabar(pesan)                                -> notifikasi kecil non-blocking (pengganti alert)
   Dibuat dari <dialog> modal supaya tampil DI ATAS dialog lain yang sedang terbuka. Mengikuti tema (warna, terang/gelap, gaya 3D / Simple / Klasik).
   Esc / ketuk latar = batal. Hanya transform + opacity (halus di 60/120/240 fps). */
(() => {
  'use strict';
  const css = `
dialog.kf{position:fixed;inset:0;margin:auto;width:min(88vw,360px);max-height:86dvh;padding:20px 18px 14px;overflow:auto;border:2px solid var(--ink);border-radius:16px;background:var(--card);color:var(--ink);box-shadow:5px 5px 0 var(--ink);opacity:0;transform:translate3d(0,14px,0) scale(.96);transition:opacity .16s linear,transform .22s cubic-bezier(.2,.9,.3,1.15);will-change:transform,opacity}
dialog.kf.in{opacity:1;transform:none}
dialog.kf.out{transition-duration:.14s,.14s;transition-timing-function:linear,cubic-bezier(.4,0,1,1)}
dialog.kf::backdrop{background:rgba(0,0,0,.55);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);opacity:0;transition:opacity .16s linear}
dialog.kf.in::backdrop{opacity:1}
.kf-ic{width:46px;height:46px;margin:0 auto 10px;display:grid;place-items:center;border-radius:50%;background:var(--bg);border:2px solid var(--ink);font-size:1.4rem;line-height:1}
.kf.bhy .kf-ic{background:var(--danger);border-color:var(--danger);color:#fff}
.kf h3{margin:0 0 6px;text-align:center;font-size:1.15rem;font-weight:800}
.kf p{margin:0 0 16px;text-align:center;color:var(--muted);font-weight:600;line-height:1.45;white-space:pre-line;overflow-wrap:anywhere}
.kf-b{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.kf-b button{padding:11px 10px;border:2px solid var(--ink);border-radius:10px;font:inherit;font-weight:800;cursor:pointer;transition:transform .12s;touch-action:manipulation}
.kf-b button:active{transform:scale(.96)}
.kf-t{background:var(--card);color:var(--ink)}
.kf-y{background:var(--ink);color:var(--bg)}
.kf.bhy .kf-y{background:var(--danger);border-color:var(--danger);color:#fff}
.kf-b button:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
html[data-ui="simple"] dialog.kf{box-shadow:0 10px 30px rgba(0,0,0,.25);border-width:1px;border-color:var(--line);border-radius:20px}
html[data-ui="simple"] .kf-b button{border-width:1px;border-radius:999px}
html[data-ui="simple"] .kf-ic{border-width:1px}
html[data-ui="klasik"] dialog.kf{box-shadow:0 8px 24px rgba(0,0,0,.3);border-width:1px;border-color:var(--line);border-radius:8px}
html[data-ui="klasik"] .kf-b button{border-width:1px;border-radius:4px}
html[data-ui="klasik"] .kf-y{background:var(--focus);border-color:var(--focus);color:var(--onf,#fff)}
html[data-ui="klasik"] .kf.bhy .kf-y{background:var(--danger);border-color:var(--danger);color:#fff}
.kf-toast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));top:auto;right:auto;margin:0;transform:translate3d(-50%,16px,0);width:max-content;max-width:min(92vw,420px);padding:11px 16px;border:2px solid var(--ink);border-radius:12px;background:var(--card);color:var(--ink);box-shadow:3px 3px 0 var(--ink);font:inherit;font-weight:700;line-height:1.4;white-space:pre-line;overflow-wrap:anywhere;opacity:0;transition:opacity .16s linear,transform .22s cubic-bezier(.2,.9,.3,1.15);z-index:2147483647;cursor:pointer}
.kf-toast.in{opacity:1;transform:translate3d(-50%,0,0)}
html[data-ui="simple"] .kf-toast{box-shadow:0 6px 20px rgba(0,0,0,.25);border-width:1px;border-radius:999px}
html[data-ui="klasik"] .kf-toast{box-shadow:0 4px 14px rgba(0,0,0,.3);border-width:1px;border-radius:6px}
@media (prefers-reduced-motion:reduce){dialog.kf,.kf-toast,.kf-b button{transition-duration:.01s!important}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const esc = s => String(s == null ? '' : s);
  // pesan yang bernada berbahaya -> tombol merah + label yang pas
  function info(msg, o) {
    const m = esc(msg).trim();
    let j = 'Konfirmasi', ya = 'Oke', ic = '❓', bhy = false;
    if (/^hapus/i.test(m)) { j = 'Hapus?'; ya = 'Hapus'; ic = '🗑'; bhy = true; }
    else if (/^batalkan/i.test(m)) { j = 'Batalkan?'; ya = 'Ya, batalkan'; ic = '⚠'; bhy = true; }
    else if (/^(ganti semua|reset|kosongkan)/i.test(m)) { j = /^ganti/i.test(m) ? 'Ganti semua?' : 'Reset?'; ya = /^ganti/i.test(m) ? 'Ya, ganti' : 'Reset'; ic = '⚠'; bhy = true; }
    else if (/^(keluar|logout)/i.test(m)) { j = 'Keluar?'; ya = 'Keluar'; ic = '↪'; }
    else if (/^(blokir|ban|tolak|cabut)/i.test(m)) { j = m.split(/\s/)[0].replace(/^./, c => c.toUpperCase()) + '?'; ya = 'Ya'; ic = '⛔'; bhy = true; }
    return Object.assign({ judul: j, ya, ic, bahaya: bhy, tidak: 'Batal' }, o || {});
  }
  let chain = Promise.resolve();
  function konfirm(pesan, opsi) {
    const run = () => new Promise(resolve => {
      const o = info(pesan, opsi), last = document.activeElement;
      const d = document.createElement('dialog'); d.className = 'kf' + (o.bahaya ? ' bhy' : ''); d.setAttribute('aria-label', o.judul);
      const body = document.createElement('div');
      body.innerHTML = '<div class="kf-ic" aria-hidden="true"></div><h3></h3><p></p><div class="kf-b"><button type="button" class="kf-t"></button><button type="button" class="kf-y"></button></div>';
      body.querySelector('.kf-ic').textContent = o.ic; body.querySelector('h3').textContent = o.judul; body.querySelector('p').textContent = esc(pesan);
      const bt = body.querySelector('.kf-t'), by = body.querySelector('.kf-y'); bt.textContent = o.tidak; by.textContent = o.ya;
      d.appendChild(body); document.body.appendChild(d);
      let done = false;
      const selesai = ok => {
        if (done) return; done = true;
        d.classList.add('out'); d.classList.remove('in');
        setTimeout(() => { try { d.close(); } catch (e) { /* abaikan */ } d.remove(); if (last && last.focus) { try { last.focus({ preventScroll: true }); } catch (e) { /* abaikan */ } } resolve(ok); }, 150);
      };
      bt.onclick = () => selesai(false); by.onclick = () => selesai(true);
      d.addEventListener('cancel', e => { e.preventDefault(); selesai(false); });
      d.addEventListener('click', e => { if (e.target === d) selesai(false); });
      try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
      void d.offsetWidth; requestAnimationFrame(() => d.classList.add('in'));
      (o.bahaya ? bt : by).focus({ preventScroll: true });   // yang berbahaya: fokus awal di "Batal" supaya Enter tidak menghapus
    });
    chain = chain.then(run, run);
    return chain;
  }

  let toast = null, tm = 0;
  function kabar(pesan) {
    const m = esc(pesan); if (!m) return;
    if (toast) { toast.remove(); toast = null; }
    clearTimeout(tm);
    const t = document.createElement('div'); t.className = 'kf-toast'; t.setAttribute('role', 'status'); t.textContent = m;
    if ('popover' in HTMLElement.prototype) { t.setAttribute('popover', 'manual'); document.body.appendChild(t); try { t.showPopover(); } catch (e) { /* abaikan */ } }
    else document.body.appendChild(t);
    toast = t; void t.offsetWidth; requestAnimationFrame(() => t.classList.add('in'));
    const tutup = () => { if (toast !== t) return; t.classList.remove('in'); setTimeout(() => { try { t.hidePopover && t.hidePopover(); } catch (e) { /* abaikan */ } t.remove(); if (toast === t) toast = null; }, 200); };
    t.onclick = tutup; tm = setTimeout(tutup, Math.min(9000, 2800 + m.length * 45));
  }
  window.konfirm = konfirm; window.kabar = kabar;
})();
