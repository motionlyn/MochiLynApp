/* v125: 1 akun chat = 1 perangkat online (aturan sebenarnya dijaga database: sesi-1-perangkat-setup.sql).
   File ini hanya mengirim sinyal "website sedang terbuka" (chat_ping) tiap ~20 detik saat tab terlihat,
   dan memberi tahu pengguna kalau perangkat ini otomatis keluar karena akunnya dipakai di perangkat lain.
   Memakai: tokenNow, rpc, saveChat, chatReset (app.js), SALDO / saldoRender (saldo.js) - dipanggil saat dibutuhkan. */
(() => {
  'use strict';
  const cfg = window.APP_CONFIG || {};
  if (!cfg.SUPABASE_URL) return;
  let busy = false;

  function info() {
    if (document.getElementById('kickNote')) return;
    const d = document.createElement('div');
    d.id = 'kickNote'; d.className = 'kick-note'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-live', 'assertive');
    d.innerHTML = '<p><b>Kamu keluar dari akun chat.</b> Akun yang sama hanya bisa online di 1 perangkat, jadi perangkat ini otomatis keluar (atau sesinya sudah habis). Masuk lagi untuk lanjut di sini; perangkat lain akan keluar.</p><button type="button" class="btn">Mengerti</button>';
    d.querySelector('button').onclick = () => d.remove();
    document.body.appendChild(d);
  }
  function keluar() {
    try {
      saveChat(null);
      if (typeof chatReset === 'function') chatReset();
      if (typeof SALDO !== 'undefined' && SALDO) { SALDO.saldo = null; if (typeof saldoRender === 'function') saldoRender(); }
    } catch (e) { /* abaikan */ }
    info();
  }
  async function ping() {
    if (busy || document.hidden) return;
    const t = typeof tokenNow === 'function' ? tokenNow() : null;
    if (!t) return;
    busy = true;
    try {
      const r = await rpc('chat_ping', { p_token: t });
      if (r && r.error === 'sesi_habis' && tokenNow() === t) keluar();
    } catch (e) { /* offline atau SQL belum dipasang: abaikan */ }
    finally { busy = false; }
  }
  setInterval(ping, 20000);
  setTimeout(ping, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
  window.addEventListener('focus', ping);
  window.addEventListener('online', ping);
})();
