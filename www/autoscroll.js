/* v76: semua chat (Chat Global website, Chat Pribadi, Chat Global AnimeLynn, chat room Nobar) dan kolom komentar:
   saat kolom ketik disentuh atau pesan dikirim, otomatis ke pesan terbaru dan kolom ketik tetap terlihat (tidak tertutup keyboard HP).
   Berdiri sendiri: hanya memakai event bubbling, tidak mengubah kode chat yang ada. */
'use strict';
(function () {
  const LISTS = '.chat-list, .dm-box, .an-rc-l';      // daftar pesan
  const FORMS = '.chat-form, .dm-form, .an-cf';       // form ketik pesan
  const isField = el => el && /^(INPUT|TEXTAREA)$/.test(el.tagName);
  const bottom = l => requestAnimationFrame(() => { l.scrollTop = l.scrollHeight; });
  const listOf = el => {
    const f = el && el.closest ? el.closest(FORMS) : null; if (!f) return null;
    for (let n = f; n && n !== document.body; n = n.parentElement) { const l = n.querySelector(LISTS); if (l) return l; }
    return null;
  };
  const watched = new WeakSet();
  const watch = l => {                                 // pesan baru masuk saat mengetik / baru kirim -> ikut ke bawah
    if (watched.has(l)) return; watched.add(l);
    new MutationObserver(() => { const a = document.activeElement; if ((isField(a) && listOf(a) === l) || (l._force || 0) > Date.now()) bottom(l); }).observe(l, { childList: true });
  };
  const settle = (el, l) => { bottom(l); try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* abaikan */ } };
  const komen = (el, ms) => ms.forEach(t => setTimeout(() => { if (document.activeElement === el) { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { /* abaikan */ } } }, t));

  document.addEventListener('focusin', e => {
    const el = e.target; if (!isField(el)) return;
    const l = listOf(el);
    if (l) { watch(l); [0, 150, 400, 800].forEach(t => setTimeout(() => { if (document.activeElement === el) settle(el, l); }, t)); }   // tunggu keyboard naik
    else if (el.closest('.an-kf')) komen(el, [300, 700]);
  });
  document.addEventListener('submit', e => {
    const f = e.target; if (!f || !f.closest) return;
    if (f.closest(FORMS)) { const l = listOf(f); if (l) { watch(l); l._force = Date.now() + 8000; bottom(l); } }
    else if (f.classList.contains('an-kf')) setTimeout(() => { const k = f.parentElement && f.parentElement.querySelector('.an-kl .an-k'); try { (k || f).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (er) { /* abaikan */ } }, 800);
  }, true);
  const onResize = () => {                             // keyboard muncul/hilang -> tetap di pesan terbaru
    const a = document.activeElement; if (!isField(a)) return;
    const l = listOf(a); if (l) settle(a, l); else if (a.closest('.an-kf')) { try { a.scrollIntoView({ block: 'center' }); } catch (e) { /* abaikan */ } }
  };
  if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
  window.addEventListener('resize', onResize);
})();
