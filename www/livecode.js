/* MOCHILIVECODE (v35): tes kode semua bahasa + live preview, halaman #livecode.
   - HTML/CSS/JS (live preview), Markdown, dan JavaScript console: langsung di browser (iframe terisolasi, tanpa server).
   - Bahasa lain: lewat Edge Function kode-run ke layanan eksekusi kode (Judge0 / Piston). Butuh kode-setup.sql + scrape-setup.sql.
   Memakai: app, esc, $, cfg, api, getToken, tokenNow, isOwner, rpc (app.js), dmLogged (dm.js), needLogin (saldo.js). */
'use strict';

const LC = { mode: 'web', ft: 'html', buf: { html: '', css: '', js: '' }, tmr: 0, ifr: null, langs: null };
const LC_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/kode-run';
const lcGet = k => { try { return localStorage.getItem('mlc:' + k); } catch (e) { return null; } };
const lcSet = (k, v) => { try { localStorage.setItem('mlc:' + k, v); } catch (e) { /* penyimpanan penuh / dimatikan */ } };

const LC_WEB = {
  html: '<h1>Halo MochiLiveCode 👋</h1>\n<button id="b">Klik aku</button>\n<p id="o"></p>',
  css: 'body{font-family:system-ui,sans-serif;text-align:center;padding:2rem}\nh1{color:#7B3FE4}\nbutton{padding:.6rem 1.2rem;font-size:1rem}',
  js: "let n = 0;\ndocument.getElementById('b').onclick = () => {\n  n++;\n  document.getElementById('o').textContent = 'Klik: ' + n;\n  console.log('klik ke', n);\n};"
};
const LC_MD = '# Judul\n\nTulis **Markdown** di sini, hasilnya tampil langsung.\n\n- item satu\n- item dua\n\n> kutipan\n\n```\nkode\n```\n\n[Tautan](https://example.com)';
const LC_JS = "console.log('Halo dari JavaScript!');\nconst a = [1, 2, 3].map(x => x * 2);\nconsole.log(a);\nconsole.log(await Promise.resolve('top-level await jalan'));";
const LC_SAMPLES = [
  [/python/i, 'name = input("Nama? ") or "dunia"\nprint(f"Halo, {name}!")\nfor i in range(1, 4):\n    print(i * i)'],
  [/c\+\+/i, '#include <iostream>\nint main() {\n  std::cout << "Halo C++!" << std::endl;\n  return 0;\n}'],
  [/c#|mono/i, 'using System;\nclass Program {\n  static void Main() {\n    Console.WriteLine("Halo C#!");\n  }\n}'],
  [/^c \(|^c$/i, '#include <stdio.h>\nint main(void) {\n  printf("Halo C!\\n");\n  return 0;\n}'],
  [/java\b(?!script)/i, 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Halo Java!");\n  }\n}'],
  [/php/i, '<?php\necho "Halo PHP!\\n";'],
  [/ruby/i, 'puts "Halo Ruby!"'],
  [/\bgo\b/i, 'package main\nimport "fmt"\nfunc main() {\n  fmt.Println("Halo Go!")\n}'],
  [/rust/i, 'fn main() {\n    println!("Halo Rust!");\n}'],
  [/kotlin/i, 'fun main() {\n    println("Halo Kotlin!")\n}'],
  [/swift/i, 'print("Halo Swift!")'],
  [/typescript/i, 'const sapa = (n: string): string => `Halo, ${n}!`;\nconsole.log(sapa("TypeScript"));'],
  [/javascript|node/i, "console.log('Halo Node.js!');"],
  [/bash|shell/i, 'echo "Halo Bash!"'],
  [/lua/i, 'print("Halo Lua!")'],
  [/perl/i, 'print "Halo Perl!\\n";'],
  [/\br\b/i, 'cat("Halo R!\\n")'],
  [/sql/i, "CREATE TABLE t(a INT, b TEXT);\nINSERT INTO t VALUES (1,'satu'),(2,'dua');\nSELECT * FROM t;"],
  [/dart/i, 'void main() {\n  print("Halo Dart!");\n}'],
  [/scala/i, 'object Main extends App {\n  println("Halo Scala!")\n}'],
  [/haskell/i, 'main :: IO ()\nmain = putStrLn "Halo Haskell!"'],
  [/pascal/i, "program Halo;\nbegin\n  writeln('Halo Pascal!');\nend."],
  [/fortran/i, "program halo\n  print *, 'Halo Fortran!'\nend program halo"]
];
const lcSampleFor = nama => { for (const [re, s] of LC_SAMPLES) if (re.test(nama)) return s; return '// tulis kode di sini'; };

/* ---------- Markdown mini (aman: HTML dari pengguna di-escape dulu) ---------- */
function lcMd(src) {
  const e = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inl = s => e(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  let h = '', list = '', fence = false, buf = [];
  const close = () => { if (list) { h += '</' + list + '>'; list = ''; } };
  for (const l of src.split('\n')) {
    if (/^```/.test(l)) { close(); if (fence) { h += '<pre><code>' + e(buf.join('\n')) + '</code></pre>'; buf = []; } fence = !fence; continue; }
    if (fence) { buf.push(l); continue; }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) { close(); h += `<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`; }
    else if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { close(); h += '<ul>'; list = 'ul'; } h += '<li>' + inl(m[1]) + '</li>'; }
    else if ((m = l.match(/^\s*\d+\.\s+(.*)/))) { if (list !== 'ol') { close(); h += '<ol>'; list = 'ol'; } h += '<li>' + inl(m[1]) + '</li>'; }
    else if ((m = l.match(/^>\s?(.*)/))) { close(); h += '<blockquote>' + inl(m[1]) + '</blockquote>'; }
    else if (/^---+$/.test(l.trim())) { close(); h += '<hr>'; }
    else if (!l.trim()) close();
    else { close(); h += '<p>' + inl(l) + '</p>'; }
  }
  if (fence) h += '<pre><code>' + e(buf.join('\n')) + '</code></pre>';
  close(); return h;
}

/* ---------- dokumen untuk iframe (terisolasi: tanpa allow-same-origin) ---------- */
const LC_HOOK = '<script>(function(){var P=parent;function s(t,a){try{P.postMessage({mlc:1,t:t,a:a},"*")}catch(e){}}function f(x){try{if(typeof x==="string")return x;if(x instanceof Error)return x.stack||x.message;return JSON.stringify(x,null,1)}catch(e){return String(x)}}["log","info","warn","error","debug"].forEach(function(k){var o=console[k];console[k]=function(){s(k,[].map.call(arguments,f));try{o.apply(console,arguments)}catch(e){}}});window.addEventListener("error",function(e){s("error",[e.message+(e.lineno?" (baris "+e.lineno+")":"")])});window.addEventListener("unhandledrejection",function(e){s("error",["Promise ditolak: "+f(e.reason)])})})();<\/script>';
const lcScr = (js, mod) => '<script' + (mod ? ' type="module"' : '') + '>' + js.replace(/<\/script/gi, '<\\/script') + '<\/script>';
function lcDoc() {
  const head = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
  if (LC.mode === 'web') return head + '<style>' + LC.buf.css.replace(/<\/style/gi, '<\\/style') + '</style></head><body>' + LC.buf.html + LC_HOOK + lcScr(LC.buf.js, false) + '</body></html>';
  if (LC.mode === 'md') return head + '<style>body{font-family:system-ui,sans-serif;line-height:1.55;padding:1rem;max-width:760px;margin:auto}pre{background:#0001;padding:.7rem;overflow:auto;border-radius:6px}code{background:#0001;padding:0 .25em;border-radius:4px}blockquote{border-left:4px solid #888;margin:0;padding-left:.8rem;color:#666}</style></head><body>' + lcMd($('#lcEd').value) + '</body></html>';
  return head + '</head><body style="font-family:monospace;padding:.5rem;color:#888">Hasil ada di panel Konsol.' + LC_HOOK + lcScr($('#lcEd').value, true) + '</body></html>';
}
function lcRender() {
  if (!LC.ifr) return;
  if (LC.mode !== 'md') $('#lcCon').innerHTML = '';
  LC.ifr.srcdoc = lcDoc();
}

/* ---------- pemanggilan server (bahasa lain) ---------- */
async function lcEdge(payload) {
  const h = { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  const r = await fetch(LC_EDGE, { method: 'POST', headers: h, body: JSON.stringify(Object.assign({ token: tokenNow() || '' }, payload)) });
  if (r.status === 404) throw new Error('Edge Function kode-run belum dipasang (README bagian AA).');
  if (r.status === 401 || r.status === 403) throw new Error('Edge Function kode-run menolak: matikan "Enforce JWT Verification".');
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('Balasan kode-run tidak dikenal.');
  if (j.error) throw new Error(({ sesi_habis: 'Sesi habis, masuk lagi.', terlalu_sering: 'Terlalu sering menjalankan kode, tunggu beberapa menit.', diblokir: 'Akun diblokir.', kode_kosong: 'Kode kosong.', kode_terlalu_besar: 'Kode terlalu besar (maks 100 KB).', stdin_terlalu_besar: 'Input terlalu besar.', layanan_gagal: 'Layanan eksekusi: ' + (j.detail || 'gagal'), url_layanan_tidak_valid: 'Alamat layanan eksekusi tidak valid (cek ⚙).' })[j.error] || (j.error + (j.detail ? ' (' + j.detail + ')' : '')));
  return j;
}
async function lcLangs() {
  if (LC.langs) return LC.langs;
  try { const c = JSON.parse(lcGet('langs') || 'null'); if (c && Date.now() - c.t < 12 * 3600e3 && c.l.length) return (LC.langs = c.l); } catch (e) { /* cache rusak */ }
  const j = await lcEdge({ aksi: 'bahasa' });
  LC.langs = j.bahasa.sort((a, b) => a.nama.localeCompare(b.nama));
  lcSet('langs', JSON.stringify({ t: Date.now(), l: LC.langs }));
  return LC.langs;
}
async function lcServer() {
  if (!dmLogged()) return needLogin('Masuk atau daftar dulu untuk menjalankan bahasa lain. (HTML/CSS/JS live preview tidak perlu login.)');
  const out = $('#lcOut'), btn = $('#lcRun'), code = $('#lcEd').value;
  if (!code.trim()) return;
  btn.disabled = true; out.hidden = false; out.className = 'lc-out'; out.textContent = '⏳ Menjalankan…'; setView('hasil');
  const t0 = Date.now();
  try {
    const j = await lcEdge({ aksi: 'jalan', bahasa: LC.mode.slice(4), kode: code, stdin: $('#lcStdin').value });
    const parts = [];
    if (j.compile) parts.push('— Kompilasi —\n' + j.compile);
    if (j.stdout) parts.push(j.stdout);
    if (j.stderr) parts.push('— Error —\n' + j.stderr);
    out.className = 'lc-out ' + (j.ok ? 'ok' : 'bad');
    out.textContent = (j.ok ? '✅ ' : '⚠ ') + j.status + (j.time ? ` · ${j.time}s` : '') + (j.memory ? ` · ${Math.round(j.memory / 1024)} MB` : '') + ` · ${((Date.now() - t0) / 1000).toFixed(1)} dtk\n\n` + (parts.join('\n\n') || '(tidak ada keluaran)');
  } catch (e) { out.className = 'lc-out bad'; out.textContent = '❌ ' + e.message; }
  btn.disabled = false;
}

/* ---------- tampilan ---------- */
function setView(v) {
  const m = $('#lcMain'); if (!m) return;
  m.dataset.v = v; document.querySelectorAll('.lc-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
const lcIsWeb = () => LC.mode === 'web', lcIsSrv = () => LC.mode.startsWith('srv:');
function lcLoadMode(mode, nama) {
  LC.mode = mode; lcSet('mode', mode);
  const ed = $('#lcEd');
  $('#lcFt').hidden = !lcIsWeb(); $('#lcStdinD').hidden = !lcIsSrv();
  LC.ifr.hidden = lcIsSrv(); $('#lcOut').hidden = !lcIsSrv() || $('#lcOut').textContent === ''; $('#lcConBox').hidden = !(lcIsWeb() || mode === 'js');
  $('#lcOpen').hidden = lcIsSrv();
  if (lcIsWeb()) {
    ['html', 'css', 'js'].forEach(k => { LC.buf[k] = lcGet('web.' + k); if (LC.buf[k] === null) LC.buf[k] = LC_WEB[k]; });
    lcFile(LC.ft || 'html');
  } else {
    ed.value = lcGet(mode) !== null ? lcGet(mode) : (mode === 'md' ? LC_MD : mode === 'js' ? LC_JS : lcSampleFor(nama || ''));
  }
  $('#lcRun').textContent = lcIsSrv() ? '▶ Jalankan' : '↻ Muat ulang';
  if (!lcIsSrv()) lcRender();
}
function lcFile(k) {
  LC.ft = k; $('#lcEd').value = LC.buf[k];
  document.querySelectorAll('#lcFt button').forEach(b => b.classList.toggle('on', b.dataset.f === k));
}
function lcSaveCur() {
  const v = $('#lcEd').value;
  if (lcIsWeb()) { LC.buf[LC.ft] = v; lcSet('web.' + LC.ft, v); } else lcSet(LC.mode, v);
}
async function lcCfgOpen() {
  if (!isOwner()) return;
  const d = dlg('lcCfgDlg', `<form id="lcCfgF"><h2>⚙ Layanan eksekusi kode</h2>
    <p class="hint">Dipakai untuk bahasa selain HTML/CSS/JS. Judge0 publik gratis tapi dibatasi dan bisa penuh; untuk stabil, pakai Judge0 / Piston milik sendiri atau RapidAPI.</p>
    <label class="fld">Jenis<select id="lcJenis"><option value="judge0">Judge0</option><option value="piston">Piston</option></select></label>
    <label class="fld">Alamat dasar API<input id="lcUrl" autocomplete="off" spellcheck="false" placeholder="https://ce.judge0.com"></label>
    <label class="fld">Header (JSON, opsional)<textarea id="lcHdr" rows="3" spellcheck="false" placeholder='{"X-Auth-Token":"..."}'></textarea></label>
    <p class="err" id="lcCfgE" role="alert"></p><div class="row"><button type="button" class="btn ghost" id="lcCfgX">Tutup</button><button class="btn" id="lcCfgS" disabled>Simpan</button></div></form>`, 'pay');
  $('#lcCfgX').onclick = () => d.close();
  try {
    const r = await api('/rest/v1/kode_pengaturan?select=kunci,nilai'); const m = Object.fromEntries(r.map(x => [x.kunci, x.nilai]));
    $('#lcJenis').value = m.kode_jenis || 'judge0'; $('#lcUrl').value = m.kode_url || 'https://ce.judge0.com'; $('#lcHdr').value = m.kode_headers && m.kode_headers !== '{}' ? m.kode_headers : ''; $('#lcCfgS').disabled = false;
  } catch (e) { $('#lcCfgE').textContent = 'Gagal memuat. Login owner lagi dan pastikan kode-setup.sql sudah dijalankan.'; }
  $('#lcCfgF').onsubmit = async e => {
    e.preventDefault();
    let hdr = $('#lcHdr').value.trim() || '{}'; try { JSON.parse(hdr); } catch (x) { $('#lcCfgE').textContent = 'Header harus JSON yang valid.'; return; }
    const set = async (kunci, nilai) => { const r = await api(`/rest/v1/kode_pengaturan?kunci=eq.${kunci}`, { method: 'PATCH', body: { nilai }, headers: { Prefer: 'return=representation' } }); if (!r || !r.length) await api('/rest/v1/kode_pengaturan', { method: 'POST', body: { kunci, nilai } }); };
    try { await set('kode_jenis', $('#lcJenis').value); await set('kode_url', $('#lcUrl').value.trim()); await set('kode_headers', hdr); lcSet('langs', ''); LC.langs = null; d.close(); lcFillLangs(); }
    catch (x) { $('#lcCfgE').textContent = 'Gagal menyimpan.'; }
  };
}
async function lcFillLangs() {
  const sel = $('#lcLang'); if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<optgroup label="Live preview (tanpa server)"><option value="web">🌐 HTML + CSS + JS</option><option value="md">📝 Markdown</option><option value="js">🟨 JavaScript (konsol browser)</option></optgroup><optgroup label="Bahasa lain (via server)" id="lcSrvG"><option value="" disabled>Memuat daftar bahasa…</option></optgroup>';
  sel.value = cur && !cur.startsWith('srv:') ? cur : (cur.startsWith('srv:') ? 'web' : 'web');
  try {
    const l = await lcLangs(); const g = $('#lcSrvG'); if (!g) return;
    g.innerHTML = l.map(x => `<option value="srv:${esc(x.id)}">${esc(x.nama)}</option>`).join('');
    const want = lcGet('mode'); if (want && want.startsWith('srv:') && l.some(x => 'srv:' + x.id === want)) { sel.value = want; lcLoadMode(want, l.find(x => 'srv:' + x.id === want).nama); }
  } catch (e) { const g = $('#lcSrvG'); if (g) g.innerHTML = '<option value="" disabled>(daftar bahasa tidak bisa dimuat: ' + esc(e.message) + ')</option>'; }
}

function viewLiveCode() {
  document.title = 'MochiLiveCode';
  const saved = lcGet('mode');
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>MochiLiveCode</h1>
    <p class="hint">Tes kodingan semua bahasa. HTML/CSS/JS tampil langsung saat mengetik; bahasa lain dijalankan lewat server (perlu login).</p>
    <div class="lc-bar"><select id="lcLang" aria-label="Bahasa"></select><button type="button" class="btn" id="lcRun">↻ Muat ulang</button><button type="button" class="mini" id="lcReset">Contoh</button><button type="button" class="mini" id="lcOpen">↗ Tab baru</button><button type="button" class="mini" id="lcCfg" hidden aria-label="Pengaturan layanan">⚙</button></div>
    <div class="lc-tabs"><button type="button" data-v="kode" class="on">✏️ Kode</button><button type="button" data-v="hasil">👁 Hasil</button></div>
    <div class="lc-main" id="lcMain" data-v="kode">
      <section class="lc-pane">
        <div class="lc-ft" id="lcFt"><button type="button" data-f="html" class="on">HTML</button><button type="button" data-f="css">CSS</button><button type="button" data-f="js">JS</button></div>
        <textarea id="lcEd" class="lc-ed" spellcheck="false" autocapitalize="none" autocomplete="off" autocorrect="off" wrap="off" aria-label="Editor kode"></textarea>
        <details id="lcStdinD" class="lc-stdin" hidden><summary>Input program (stdin)</summary><textarea id="lcStdin" rows="3" spellcheck="false" placeholder="Teks yang dibaca program (opsional)"></textarea></details>
      </section>
      <section class="lc-pane">
        <iframe id="lcFrame" class="lc-frame" title="Hasil live preview" sandbox="allow-scripts allow-modals allow-forms allow-popups allow-popups-to-escape-sandbox allow-pointer-lock"></iframe>
        <pre id="lcOut" class="lc-out" hidden></pre>
        <div class="lc-conbox" id="lcConBox"><div class="lc-conh"><b>Konsol</b><button type="button" class="mini" id="lcConClr">Bersihkan</button></div><div id="lcCon" class="lc-con" aria-live="polite"></div></div>
      </section>
    </div>`;
  LC.ifr = $('#lcFrame');
  document.querySelectorAll('.lc-tabs button').forEach(b => { b.onclick = () => setView(b.dataset.v); });
  document.querySelectorAll('#lcFt button').forEach(b => { b.onclick = () => { lcSaveCur(); lcFile(b.dataset.f); }; });
  const ed = $('#lcEd');
  ed.addEventListener('input', () => { lcSaveCur(); if (!lcIsSrv()) { clearTimeout(LC.tmr); LC.tmr = setTimeout(lcRender, 450); } });
  ed.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); const s = ed.selectionStart; ed.setRangeText('  ', s, ed.selectionEnd, 'end'); ed.dispatchEvent(new Event('input')); } });
  $('#lcLang').onchange = e => { lcSaveCur(); const v = e.target.value, o = e.target.selectedOptions[0]; lcLoadMode(v, o ? o.textContent : ''); setView('kode'); };
  $('#lcRun').onclick = () => { lcSaveCur(); if (lcIsSrv()) lcServer(); else { lcRender(); setView('hasil'); } };
  $('#lcReset').onclick = async () => {
    if (!(await konfirm('Kembalikan kode ke contoh awal? Kode yang kamu tulis untuk mode ini akan diganti.'))) return;
    if (lcIsWeb()) { ['html', 'css', 'js'].forEach(k => { LC.buf[k] = LC_WEB[k]; lcSet('web.' + k, LC_WEB[k]); }); lcFile(LC.ft); }
    else { const o = $('#lcLang').selectedOptions[0]; ed.value = LC.mode === 'md' ? LC_MD : LC.mode === 'js' ? LC_JS : lcSampleFor(o ? o.textContent : ''); lcSet(LC.mode, ed.value); }
    if (!lcIsSrv()) lcRender();
  };
  $('#lcOpen').onclick = () => { const u = URL.createObjectURL(new Blob([lcDoc()], { type: 'text/html' })); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  $('#lcConClr').onclick = () => { $('#lcCon').innerHTML = ''; };
  const cfgB = $('#lcCfg'); cfgB.hidden = !isOwner(); cfgB.onclick = lcCfgOpen;
  lcFillLangs();
  const start = saved && !saved.startsWith('srv:') ? saved : 'web';
  $('#lcLang').value = start; lcLoadMode(start);
}
// konsol dari iframe
window.addEventListener('message', e => {
  if (!LC.ifr || e.source !== LC.ifr.contentWindow || !e.data || e.data.mlc !== 1) return;
  const con = document.getElementById('lcCon'); if (!con) return;
  const t = ['log', 'info', 'warn', 'error', 'debug'].includes(e.data.t) ? e.data.t : 'log';
  const row = document.createElement('div'); row.className = 'lc-cl ' + t; row.textContent = (e.data.a || []).map(String).join(' ').slice(0, 4000);
  con.appendChild(row); while (con.childElementCount > 300) con.firstChild.remove(); con.scrollTop = con.scrollHeight;
});
if (location.hash === '#livecode' && typeof route === 'function') route();
