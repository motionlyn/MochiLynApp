/* UPSCALING WEBGL (v38): memperbesar gambar / video (2x, 4x, 6x, 8x, 12x) dengan GPU + naikkan FPS (x2, x4), halaman #upscale.
   - Urutan: (1) file asli diunggah ke DropToCDN (lewat Edge Function upscale-upload; TIDAK ke Supabase Storage / database),
             (2) diproses di GPU browser (WebGL2: engine HD = upsample searah tepi bertahap + penajaman adaptif di resolusi keluaran), (3) hasil bisa diunduh dan (opsional) diunggah ke DropToCDN.
   - Gambar: dirender per petak 2048x2048 lalu digabung, jadi bisa sangat besar (dibatasi batas canvas browser).
   - Video: diputar real-time lalu direkam (MediaRecorder) dengan suara asli. FPS naik = menyisipkan frame campuran (blend) di antara 2 frame asli.
   Memakai: app, esc, $, cfg, isOwner, tokenNow, chat, needLogin, rpc (app.js / saldo.js), pickUrl, stkUploadDirect (stiker.js). */
'use strict';

const UP_EDGE = (cfg.SUPABASE_URL || '') + '/functions/v1/upscale-upload';
const UP_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const UP_SC = [2, 4, 6, 8, 12], UP_FP = [1, 2, 4];
const UP = { file: null, kind: '', url: '', w: 0, h: 0, dur: 0, busy: false, stop: null, out: null, outUrl: '', cdnSrc: '', cdnOut: '', opt: { sc: 4, fp: 1, q: 'hd', sharp: 60, fmt: 'png' } };
const upGet = k => { try { return localStorage.getItem('mup:' + k); } catch (e) { return null; } };
const upSet = (k, v) => { try { localStorage.setItem('mup:' + k, v); } catch (e) { /* abaikan */ } };
const upErr = m => { const e = new Error(m); e.userMsg = m; return e; };
const upWait = ms => new Promise(r => setTimeout(r, ms));
const upMB = n => (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB';

/* ---------- unggah ke DropToCDN (lewat server, bukan Supabase Storage) ---------- */
async function upCdn(blob, nama, diam) {
  if (!isOwner() && !(typeof chat !== 'undefined' && chat)) { if (!diam && typeof needLogin === 'function') needLogin('Masuk atau daftar dulu untuk mengunggah ke DropToCDN.'); throw upErr('Belum masuk akun Chat, jadi tidak bisa mengunggah ke DropToCDN.'); }
  const fd = new FormData(); fd.append('file', blob, nama); fd.append('token', tokenNow() || '');
  const h = { apikey: cfg.SUPABASE_ANON_KEY };
  if (isOwner()) { try { const t = await getToken(); if (t) h.Authorization = 'Bearer ' + t; } catch (e) { /* lanjut */ } }
  let up, off = '';
  try {
    const res = await fetch(UP_EDGE, { method: 'POST', headers: h, body: fd });
    if (res.status === 404) off = 'belum_dipasang'; else if (res.status === 401 || res.status === 403) off = 'jwt';
    else {
      const j = await res.json().catch(() => null);
      if (!j) off = 'balasan_aneh';
      else if (j.error === 'file_terlalu_besar') throw upErr('File terlalu besar untuk DropToCDN lewat server (maks 50 MB).');
      else if (j.error === 'bukan_gambar') throw upErr('Hanya gambar / video yang bisa diunggah.');
      else if (j.error === 'sesi_habis') throw upErr('Sesi habis. Masuk lagi ke akun Chat.');
      else if (j.error === 'kunci_kosong') throw upErr('API key DropToCDN belum diisi (Owner: Chat > Stiker > ⚙).');
      else if (j.error) throw upErr('Fungsi upscale-upload bermasalah: ' + (j.detail || j.error));
      else up = { status: j.status, txt: j.raw || '' };
    }
  } catch (e) { if (e.userMsg) throw e; off = 'jaringan'; }
  if (off) {
    // cadangan: langsung dari browser (hanya jalan kalau DropToCDN mengizinkan CORS)
    if (blob.size > 3 * 1024 * 1024) throw upErr('Fungsi "upscale-upload" belum terpasang / menolak (' + off + '). Pasang dulu (README bagian AD). Lihat juga: Edge Function harus "Enforce JWT Verification" mati.');
    const k = await rpc('stiker_kunci', { p_token: tokenNow() });
    if (k.error) throw upErr('Tidak bisa mengambil kunci DropToCDN: ' + k.error);
    up = await stkUploadDirect(blob, nama, k.key, off);
  }
  let j = null; try { j = JSON.parse(up.txt); } catch (e) { /* bukan JSON */ }
  if (!(up.status >= 200 && up.status < 300)) throw upErr(`DropToCDN menolak (${up.status}). ` + String((j && (j.message || j.error)) || up.txt).slice(0, 120));
  const url = pickUrl(j) || (/^https:\/\/\S+$/.test(up.txt.trim()) ? up.txt.trim() : null);
  if (!url) throw upErr('Upload berhasil tapi alamat file tidak terbaca dari balasan DropToCDN.');
  return url;
}

/* ---------- WebGL2 ---------- */
const UP_VS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
const UP_FS_MIX = `#version 300 es
precision highp float; uniform sampler2D a,b; uniform float m; out vec4 o;
void main(){ ivec2 q=ivec2(gl_FragCoord.xy); o=mix(texelFetch(a,q,0),texelFetch(b,q,0),m); }`;
/* ENGINE HD: (1) upsample searah tepi (kernel Lanczos yang dipanjangkan searah garis tepi dan dipersempit tegak lurus tepi, orientasi dari structure tensor,
   mirip ide FSR EASU) dilakukan BERTAHAP (tiap langkah <= ~2x supaya tepi tetap tajam), lalu (2) penajaman adaptif di resolusi KELUARAN (CAS + unsharp terbatas). */
const UP_FS_E = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D t; uniform vec2 org, osz; out vec4 o;
float lum(vec4 c){ return dot(c.rgb, vec3(0.299,0.587,0.114)); }
float lz(float x){ x=abs(x); if(x<1e-5) return 1.0; if(x>=2.0) return 0.0; float p=3.14159265*x; return 2.0*sin(p)*sin(p*0.5)/(p*p); }
void main(){
  ivec2 sz=textureSize(t,0), hi=sz-ivec2(1);
  vec2 p=org+gl_FragCoord.xy;
  vec2 s=p/osz*vec2(sz)-0.5;
  ivec2 b=ivec2(floor(s)); vec2 f=s-vec2(b);
  float L[16];
  for(int j=0;j<4;j++) for(int i=0;i<4;i++) L[j*4+i]=lum(texelFetch(t,clamp(b+ivec2(i-1,j-1),ivec2(0),hi),0));
  float a=0.0, bb=0.0, c=0.0;
  for(int j=0;j<2;j++) for(int i=0;i<2;i++){
    int x=i+1, y=j+1;
    float gx=(L[y*4+x+1]-L[y*4+x-1])*0.5, gy=(L[(y+1)*4+x]-L[(y-1)*4+x])*0.5;
    float w=(i==0?1.0-f.x:f.x)*(j==0?1.0-f.y:f.y);
    a+=w*gx*gx; bb+=w*gy*gy; c+=w*gx*gy;
  }
  float df=a-bb, rt=sqrt(df*df+4.0*c*c);
  float l1=0.5*(a+bb+rt), l2=0.5*(a+bb-rt);
  float coh=(l1-l2)/(l1+l2+1e-6), str=smoothstep(0.0003,0.008,l1), k=coh*str;
  float th=0.5*atan(2.0*c,df);
  vec2 n=vec2(cos(th),sin(th)), tg=vec2(-n.y,n.x);
  float ea=1.0+0.9*k, eb=1.0-0.35*k;
  vec4 acc=vec4(0.0), mn=vec4(9.0), mx=vec4(-9.0); float ws=0.0;
  for(int j=-2;j<=3;j++) for(int i=-2;i<=3;i++){
    vec4 px=texelFetch(t,clamp(b+ivec2(i,j),ivec2(0),hi),0);
    vec2 d=vec2(float(i),float(j))-f;
    float dn=dot(d,n), dt=dot(d,tg);
    float w=lz(sqrt(dt*dt/(ea*ea)+dn*dn/(eb*eb)));
    acc+=w*px; ws+=w;
    if(i>=0&&i<=1&&j>=0&&j<=1){ mn=min(mn,px); mx=max(mx,px); }
  }
  vec4 r=(abs(ws)>1e-4)?acc/ws:texelFetch(t,clamp(b,ivec2(0),hi),0);
  vec4 rg=mx-mn;
  r=clamp(r,mn-0.15*rg,mx+0.15*rg);
  o=clamp(r,0.0,1.0);
}`;
const UP_FS_S = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D t; uniform vec2 cv; uniform int M; uniform float cas, usm; out vec4 o;
vec4 P(ivec2 q){ return texelFetch(t,q,0); }
void main(){
  ivec2 q=ivec2(int(gl_FragCoord.x), int(cv.y-gl_FragCoord.y))+ivec2(M);
  vec4 e=P(q), n=P(q+ivec2(0,-1)), s=P(q+ivec2(0,1)), w=P(q+ivec2(-1,0)), r=P(q+ivec2(1,0));
  vec3 mn=min(min(min(n.rgb,s.rgb),min(w.rgb,r.rgb)),e.rgb), mx=max(max(max(n.rgb,s.rgb),max(w.rgb,r.rgb)),e.rgb);
  vec3 amp=sqrt(clamp(min(mn,2.0-mx)/max(mx,vec3(1e-4)),0.0,1.0));
  float peak=-1.0/mix(8.0,5.0,cas);
  vec3 wv=amp*peak;
  vec3 c=clamp(((n.rgb+s.rgb+w.rgb+r.rgb)*wv+e.rgb)/(1.0+4.0*wv),0.0,1.0);
  vec3 bl=(e.rgb*4.0+n.rgb+s.rgb+w.rgb+r.rgb)/8.0;
  c=c+usm*(c-bl);
  vec3 rg=mx-mn; c=clamp(c,mn-0.1*rg,mx+0.1*rg);
  c=clamp(c,0.0,1.0); c=min(c,vec3(e.a));
  o=vec4(c,e.a);
}`;
function upProg(gl, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw upErr('Shader gagal: ' + gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, UP_VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw upErr('Program WebGL gagal: ' + gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  return { p, u };
}
function upTex(gl, w, h) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return t;
}
function upGL(canvas, alpha) {
  const gl = canvas.getContext('webgl2', { alpha, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) throw upErr('Browser / perangkat ini tidak mendukung WebGL2.');
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  return gl;
}
function upUseTex(gl, unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
// gambar segitiga layar penuh; kalau rows > 0 dipecah per baris (scissor) supaya GPU tidak kena batas waktu
async function upDrawRows(gl, W, H, rows, tick) {
  if (!rows || H <= rows) { gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
  gl.enable(gl.SCISSOR_TEST);
  for (let y = 0; y < H; y += rows) { gl.scissor(0, y, W, Math.min(rows, H - y)); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish(); if (tick) await tick(y + rows >= H ? 1 : (y + rows) / H); }
  gl.disable(gl.SCISSOR_TEST);
}
// langkah-langkah: tiap langkah <= ~2x (mode bertahap), langkah terakhir menghasilkan ukuran akhir persis
function upSteps(w, h, ow, oh, hd) {
  const R = Math.max(ow / w, oh / h), n = hd ? Math.max(1, Math.ceil(Math.log2(Math.max(R, 1)) - 1e-9)) : 1, d = [];
  for (let k = 1; k < n; k++) { const f = Math.pow(R, k / n); d.push([Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f))]); }
  d.push([ow, oh]); return d;
}
function upEngine(gl, w, h, pl, hd) {
  const PE = upProg(gl, UP_FS_E), PS = upProg(gl, UP_FS_S), mxT = gl.getParameter(gl.MAX_TEXTURE_SIZE), M = 4;
  const dims = upSteps(w, h, pl.ow, pl.oh, hd);
  const mids = dims.slice(0, -1).map(([a, b]) => {
    if (Math.max(a, b) > mxT) throw upErr('Ukuran antara terlalu besar untuk GPU ini. Pilih skala lebih kecil.');
    const t = upTex(gl, a, b), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w: a, h: b };
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const setE = (cur, m, ox, oy, osw, osh) => { gl.useProgram(PE.p); upUseTex(gl, 0, cur); gl.uniform1i(PE.u.t, 0); gl.uniform2f(PE.u.org, ox, oy); gl.uniform2f(PE.u.osz, osw, osh); };
  return {
    M, steps: dims.length,
    target(tw, th) {
      if (Math.max(tw, th) > mxT) throw upErr('Ukuran terlalu besar untuk GPU ini. Pilih skala lebih kecil.');
      const t = upTex(gl, tw, th), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { t, f, w: tw, h: th };
    },
    midsSync(src) {
      let cur = src;
      for (const m of mids) { gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.viewport(0, 0, m.w, m.h); setE(cur, m, 0, 0, m.w, m.h); gl.drawArrays(gl.TRIANGLES, 0, 3); cur = m.t; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); return cur;
    },
    async mids(src, rows, onStep) {
      let cur = src;
      for (let k = 0; k < mids.length; k++) {
        const m = mids[k]; gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.viewport(0, 0, m.w, m.h); setE(cur, m, 0, 0, m.w, m.h);
        await upDrawRows(gl, m.w, m.h, rows, p => onStep ? onStep(k + 1, dims.length, p) : upWait(0)); cur = m.t;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); return cur;
    },
    // render satu area akhir (X,Y) berukuran cw x ch ke kanvas: upsample ke T (dengan tepi M px) lalu penajaman
    final(cur, T, X, Y, cw, ch, cas, usm) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(0, 0, T.w, T.h); setE(cur, null, X - M, Y - M, pl.ow, pl.oh); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch); gl.useProgram(PS.p); upUseTex(gl, 0, T.t);
      gl.uniform1i(PS.u.t, 0); gl.uniform2f(PS.u.cv, cw, ch); gl.uniform1i(PS.u.M, M); gl.uniform1f(PS.u.cas, cas); gl.uniform1f(PS.u.usm, usm); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}
const upCas = o => o.sharp / 100, upUsm = o => o.sharp / 100 * 0.6;

/* ---------- rencana ukuran (dibatasi browser) ---------- */
function upPlan(w, h, kind, sc) {
  const maxSide = kind === 'video' ? 7680 : (UP_IOS ? 4096 : 16384);
  const maxArea = kind === 'video' ? 7680 * 4320 : (UP_IOS ? 16e6 : 120e6);
  const eff = Math.min(sc, maxSide / Math.max(w, h), Math.sqrt(maxArea / (w * h)));
  let ow = Math.max(2, Math.floor(w * eff)), oh = Math.max(2, Math.floor(h * eff));
  if (kind === 'video') { ow -= ow % 2; oh -= oh % 2; }
  return { ow, oh, eff: ow / w, cut: ow / w < sc - 0.01 };
}
function upInfo() {
  const e = $('#upInfo'); if (!e) return;
  if (!UP.file) { e.textContent = ''; return; }
  const o = UP.opt, pl = upPlan(UP.w, UP.h, UP.kind, o.sc);
  let t = `Sumber ${UP.w}×${UP.h} (${upMB(UP.file.size)}${UP.kind === 'video' ? ', ' + Math.round(UP.dur) + ' dtk' : ''}) → keluaran ${pl.ow}×${pl.oh} (${pl.eff.toFixed(1).replace(/\.0$/, '')}×, ${(pl.ow * pl.oh / 1e6).toFixed(1)} MP).`;
  if (pl.cut) t += ` Dikurangi dari ${o.sc}× karena batas ${UP.kind === 'video' ? 'perekam video (maks 7680 px / 33 MP)' : 'canvas browser'}.`;
  if (UP.kind === 'video') {
    t += ` FPS keluaran = FPS asli × ${o.fp}.`;
    if (pl.ow * pl.oh * 30 * o.fp > 3e8) t += ' ⚠ Sangat berat: kemungkinan patah-patah / frame hilang kalau GPU tidak kuat. Kecilkan skala atau FPS.';
    t += ' Diproses real-time: lama proses = lama video, biarkan tab ini tetap terbuka.';
  } else if (pl.ow * pl.oh > 6e7) t += ' ⚠ Besar sekali: butuh RAM / GPU kuat dan bisa lama.';
  e.textContent = t;
}

/* ---------- halaman ---------- */
function viewUpscale() {
  document.title = 'Upscaling WebGL';
  upCleanup(true);
  const sv = k => upGet(k);
  UP.opt = { sc: +sv('sc') || 4, fp: +sv('fp') || 1, q: sv('eng') === 'cepat' ? 'cepat' : 'hd', sharp: sv('sh2') === null ? 60 : +sv('sh2'), fmt: sv('fmt') || 'png' };
  if (!UP_SC.includes(UP.opt.sc)) UP.opt.sc = 4; if (!UP_FP.includes(UP.opt.fp)) UP.opt.fp = 1;
  app.innerHTML = `<a class="back" href="#">Menu utama</a><h1>Upscaling WebGL</h1>
    <p class="hint">Perbesar gambar / video (memperbanyak piksel) dengan GPU, dan naikkan FPS video. <b>GPU &amp; CPU kamu harus kuat!!</b> File asli diunggah ke DropToCDN dulu (bukan ke Supabase), lalu diproses di perangkatmu.</p>
    <section class="notice up-box">
      <label class="fld">Pilih gambar / video<input type="file" id="upFile" accept="image/*,video/*"></label>
      <div id="upInfo" class="hint"></div>
      <div class="up-grp"><b>Perbesar piksel</b><div class="up-seg" id="upSc">${UP_SC.map(s => `<button type="button" class="mini${s === UP.opt.sc ? ' on' : ''}" data-v="${s}">${s}×</button>`).join('')}</div></div>
      <div class="up-grp" id="upFpG"><b>Naikkan FPS (video)</b><div class="up-seg" id="upFp">${UP_FP.map(s => `<button type="button" class="mini${s === UP.opt.fp ? ' on' : ''}" data-v="${s}">${s === 1 ? 'Asli' : '×' + s}</button>`).join('')}</div>
        <p class="hint">Tiap 1 frame asli dijadikan 2 atau 4 frame dengan campuran halus di antaranya: cuma memperhalus gerakan, tidak mencolok.</p></div>
      <div class="up-row">
        <label class="fld">Mesin HD<select id="upQ"><option value="hd">HD Bertahap + deteksi tepi (terbaik)</option><option value="cepat">HD Cepat (1 langkah, lebih ringan)</option></select></label>
        <label class="fld">Ketajaman &amp; detail <output id="upShO"></output><input type="range" id="upSh" min="0" max="100" step="5"></label>
        <label class="fld" id="upFmtG">Format gambar<select id="upFmt"><option value="png">PNG (tanpa kehilangan)</option><option value="webp">WebP</option><option value="jpeg">JPEG</option></select></label>
      </div>
      <div class="up-row"><button type="button" class="btn" id="upGo" disabled>▶ Unggah &amp; proses</button><button type="button" class="mini" id="upStop" hidden>■ Berhenti</button></div>
      <div id="upSt" class="note" aria-live="polite"></div>
      <div id="upPrev" class="up-prev" hidden><canvas id="upPv" width="320" height="180"></canvas></div>
      <div id="upRes"></div>
    </section>
    <section class="notice up-box"><h2>Riwayat Upscaling</h2><div id="upHist"></div></section>`;
  $('#upQ').value = UP.opt.q; $('#upSh').value = UP.opt.sharp; $('#upFmt').value = UP.opt.fmt; $('#upShO').textContent = UP.opt.sharp + '%';
  $('#upFpG').hidden = true; $('#upFmtG').hidden = false;
  const seg = (id, key) => document.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => { if (UP.busy) return; UP.opt[key] = +b.dataset.v; upSet(key, UP.opt[key]); document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); upInfo(); });
  seg('upSc', 'sc'); seg('upFp', 'fp');
  $('#upQ').onchange = e => { UP.opt.q = e.target.value; upSet('eng', UP.opt.q); };
  $('#upSh').oninput = e => { UP.opt.sharp = +e.target.value; $('#upShO').textContent = UP.opt.sharp + '%'; upSet('sh2', UP.opt.sharp); };
  $('#upFmt').onchange = e => { UP.opt.fmt = e.target.value; upSet('fmt', UP.opt.fmt); };
  $('#upFile').onchange = e => upPick(e.target.files && e.target.files[0]);
  $('#upGo').onclick = () => upStart();
  $('#upStop').onclick = () => { if (UP.stop) UP.stop(); };
  rwRender($('#upHist'), 'Upscale');
}
async function upPick(f) {
  if (UP.busy) return;
  upCleanup(false); $('#upRes').innerHTML = ''; $('#upSt').textContent = ''; $('#upGo').disabled = true;
  if (!f) return;
  const kind = /^video\//.test(f.type) ? 'video' : /^image\//.test(f.type) ? 'image' : '';
  if (!kind) { $('#upSt').textContent = 'File harus gambar atau video.'; return; }
  UP.file = f; UP.kind = kind; UP.url = URL.createObjectURL(f); UP.cdnSrc = '';
  try {
    if (kind === 'image') { const im = new Image(); im.src = UP.url; await im.decode(); UP.w = im.naturalWidth; UP.h = im.naturalHeight; }
    else {
      const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = UP.url;
      await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('x')); });
      UP.w = v.videoWidth; UP.h = v.videoHeight; UP.dur = v.duration || 0; v.removeAttribute('src'); v.load();
    }
  } catch (e) { UP.file = null; $('#upSt').textContent = 'File tidak bisa dibaca browser ini (format tidak didukung).'; return; }
  $('#upFpG').hidden = kind !== 'video'; $('#upFmtG').hidden = kind !== 'image';
  $('#upGo').disabled = false; upInfo();
}
function upCleanup(all) {
  if (UP.stop && UP.busy) { try { UP.stop(); } catch (e) { /* abaikan */ } }
  if (UP.outUrl) { URL.revokeObjectURL(UP.outUrl); UP.outUrl = ''; } UP.out = null; UP.cdnOut = '';
  if (all && UP.url) { URL.revokeObjectURL(UP.url); UP.url = ''; UP.file = null; }
  if (!all && UP.url) { URL.revokeObjectURL(UP.url); UP.url = ''; }
}
window.addEventListener('hashchange', () => { if (location.hash !== '#upscale' && (UP.url || UP.outUrl || UP.busy)) upCleanup(true); });

function upSt(t) { const e = $('#upSt'); if (e) e.textContent = t; }
function upBusy(b) { UP.busy = b; const g = $('#upGo'), s = $('#upStop'); if (g) g.disabled = b || !UP.file; if (s) s.hidden = !b; const f = $('#upFile'); if (f) f.disabled = b; }

/* pemberitahuan: file asli mau diunggah ke DropToCDN dulu atau tidak? (null = dibatalkan) */
function upTanya() {
  return new Promise(res => {
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    const d = dlg('upAsk', `<h2>Upload ke DropToCDN?</h2><p class="hint">File asli (${upMB(UP.file.size)}) bisa diunggah ke DropToCDN dulu sebelum diproses (perlu login akun Chat, maks 50 MB). Tidak wajib: kalau tidak perlu, langsung diproses di perangkatmu.</p>
      <div class="row"><button type="button" class="btn ghost" id="upAn">Tidak perlu</button><button type="button" class="btn" id="upAy">Upload dulu</button></div>`, 'pay');
    d.onDlgClose = () => fin(null);
    $('#upAy').onclick = () => { fin(true); d.close(); };
    $('#upAn').onclick = () => { fin(false); d.close(); };
  });
}
async function upStart(skip) {
  if (UP.busy || !UP.file) return;
  UP.stopped = false; upBusy(true); $('#upRes').innerHTML = '';
  if (UP.outUrl) { URL.revokeObjectURL(UP.outUrl); UP.outUrl = ''; } UP.out = null; UP.cdnOut = '';
  try {
    if (skip === undefined) { const a = await upTanya(); if (a === null) { upSt(''); return; } skip = !a; }
    if (!skip) {
      upSt('1/3 Mengunggah file asli ke DropToCDN (' + upMB(UP.file.size) + ')…');
      try { UP.cdnSrc = await upCdn(UP.file, UP.file.name || (UP.kind === 'video' ? 'video.mp4' : 'gambar.png')); }
      catch (e) {
        upSt('⚠ ' + (e.userMsg || 'Upload ke DropToCDN gagal.'));
        $('#upRes').innerHTML = '<button type="button" class="btn" id="upSkip">Lanjut proses tanpa upload</button>';
        $('#upSkip').onclick = () => upStart(true); return;
      }
    }
    const link = UP.cdnSrc ? `File asli di DropToCDN: ${UP.cdnSrc}` : 'Dilewati: file asli tidak diunggah.';
    upSt(link + '\n2/3 Memproses di GPU…');
    const r = UP.kind === 'image' ? await upImage() : await upVideo();
    if (!r) { upSt('Dihentikan.'); return; }
    UP.out = r.blob; UP.outUrl = URL.createObjectURL(r.blob);
    upSt(link + `\n3/3 Selesai: ${r.ow}×${r.oh}${r.fps ? ', ' + r.fps + ' fps' : ''}, ${upMB(r.blob.size)}.`);
    upResult(r);
  } catch (e) { upSt('⚠ ' + (e && e.userMsg ? e.userMsg : 'Gagal memproses: ' + (e && e.message || e))); }
  finally { upBusy(false); const p = $('#upPrev'); if (p) p.hidden = true; }
}
async function upResult(r) {
  const kode = rwKode(), nama = `MochiLyn-Upscale-${kode}.${r.ext}`;
  $('#upRes').innerHTML = (UP.kind === 'video' ? `<video class="up-out" controls playsinline src="${UP.outUrl}"></video>` : `<img class="up-out" alt="Hasil upscale" src="${UP.outUrl}">`) +
    `<div class="up-row"><a class="btn" href="${UP.outUrl}" download="${esc(nama)}">⬇ Unduh</a></div><div id="upUpO" class="hint">Menyimpan ke riwayat…</div>`;
  const s = await rwSimpan('Upscale', r.blob, r.ext, { info: `${r.ow}×${r.oh}${r.fps ? ', ' + r.fps + ' fps' : ''}` }, kode);
  const o = $('#upUpO'); if (o) { o.textContent = s.pesan; rwTawar(o, s.rec, 'Upscale', $('#upHist')); }
  rwRender($('#upHist'), 'Upscale');
}

/* ---------- GAMBAR: render per petak ---------- */
async function upImage() {
  const o = UP.opt, w = UP.w, h = UP.h, pl = upPlan(w, h, 'image', o.sc);
  let bmp; try { bmp = await createImageBitmap(UP.file, { premultiplyAlpha: 'none' }); } catch (e) { throw upErr('Gambar tidak bisa didekode.'); }
  const TS = 2048, glc = document.createElement('canvas'); glc.width = glc.height = TS;
  const gl = upGL(glc, true);
  if (Math.max(w, h) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw upErr('Gambar sumber terlalu besar untuk GPU ini.');
  const tex = upTex(gl, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  upUseTex(gl, 0, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); bmp.close && bmp.close();
  const E = upEngine(gl, w, h, pl, o.q !== 'cepat'), T = E.target(TS + 2 * E.M, TS + 2 * E.M);
  let stop = false; UP.stop = () => { stop = true; };
  const msg = (k, n, p) => { upSt(`2/3 Memproses di GPU… langkah ${k}/${n} (HD bertahap) ${Math.round(p * 100)}%`); return upWait(0); };
  const cur = await E.mids(tex, 1024, msg);
  const big = document.createElement('canvas'); big.width = pl.ow; big.height = pl.oh;
  const ctx = big.getContext('2d'); if (!ctx) throw upErr('Canvas hasil terlalu besar untuk perangkat ini. Pilih skala lebih kecil.');
  const fmt = o.fmt === 'jpeg' ? 'image/jpeg' : o.fmt === 'webp' && Math.max(pl.ow, pl.oh) <= 16383 ? 'image/webp' : 'image/png';
  if (fmt === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, pl.ow, pl.oh); }
  const nx = Math.ceil(pl.ow / TS), ny = Math.ceil(pl.oh / TS); let n = 0;
  for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
    if (stop) { gl.getExtension('WEBGL_lose_context') && gl.getExtension('WEBGL_lose_context').loseContext(); return null; }
    const X = tx * TS, Y = ty * TS, tw = Math.min(TS, pl.ow - X), th = Math.min(TS, pl.oh - Y);
    E.final(cur, T, X, Y, TS, TS, upCas(o), upUsm(o)); gl.finish();
    ctx.drawImage(glc, 0, 0, tw, th, X, Y, tw, th);
    n++; upSt(`2/3 Memproses di GPU… penajaman akhir ${Math.round(n / (nx * ny) * 100)}% (petak ${n}/${nx * ny})`); await upWait(0);
  }
  const le = gl.getExtension('WEBGL_lose_context'); le && le.loseContext();
  upSt('2/3 Menyimpan hasil (' + fmt.replace('image/', '').toUpperCase() + ')…'); await upWait(20);
  const blob = await new Promise(r => big.toBlob(r, fmt, 0.92));
  big.width = big.height = 0;
  if (!blob || blob.size < 100) throw upErr('Browser gagal menyimpan gambar sebesar ini. Pilih skala lebih kecil atau format PNG.');
  return { blob, ow: pl.ow, oh: pl.oh, eff: pl.eff, ext: fmt === 'image/jpeg' ? 'jpg' : fmt === 'image/webp' ? 'webp' : 'png' };
}

/* ---------- VIDEO: putar real-time, upscale tiap frame di GPU, sisipkan frame campuran, rekam ---------- */
async function upVideo() {
  const o = UP.opt, N = o.fp;
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) throw upErr('Browser ini belum mendukung pemrosesan video (requestVideoFrameCallback). Pakai Chrome / Edge / Safari / Firefox terbaru.');
  if (typeof MediaRecorder === 'undefined') throw upErr('Browser ini tidak punya MediaRecorder.');
  const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = UP.url;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(upErr('Video tidak bisa diputar di browser ini.')); });
  const w = v.videoWidth, h = v.videoHeight, pl = upPlan(w, h, 'video', o.sc);
  const glc = document.createElement('canvas'); glc.width = pl.ow; glc.height = pl.oh;
  const gl = upGL(glc, false);
  if (Math.max(pl.ow, pl.oh) > gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || Math.max(w, h) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw upErr('Ukuran terlalu besar untuk GPU ini. Pilih skala lebih kecil.');
  const PM = upProg(gl, UP_FS_MIX), E = upEngine(gl, w, h, pl, o.q !== 'cepat'), TT = E.target(pl.ow + 2 * E.M, pl.oh + 2 * E.M);
  let tA = upTex(gl, w, h), tB = upTex(gl, w, h); const tM = upTex(gl, w, h);
  const fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tM, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

  // audio asli (lewat WebAudio supaya tidak bunyi di speaker)
  let actx = null, adest = null;
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); const src = actx.createMediaElementSource(v); adest = actx.createMediaStreamDestination(); src.connect(adest); await actx.resume(); } catch (e) { adest = null; }

  const big = pl.ow * pl.oh > 8.5e6;
  const cands = big ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4']
    : ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = cands.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || '';
  const track = glc.captureStream(0).getVideoTracks()[0];
  const ms = new MediaStream([track].concat(adest ? adest.stream.getAudioTracks() : []));
  const bps = Math.min(80e6, Math.max(6e6, pl.ow * pl.oh * 30 * N * 0.06));
  let rec; try { rec = new MediaRecorder(ms, Object.assign({ videoBitsPerSecond: bps }, mime ? { mimeType: mime } : {})); } catch (e) { throw upErr('Perekam video gagal dibuat untuk ukuran ini: ' + (e.message || e)); }
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };

  const ucan = $('#upPv'), uctx = ucan ? ucan.getContext('2d') : null; const pv = $('#upPrev'); if (pv) pv.hidden = false;
  if (ucan) { ucan.width = 320; ucan.height = Math.max(2, Math.round(320 * pl.oh / pl.ow)); }
  const drawPrev = () => { if (uctx) { try { uctx.drawImage(glc, 0, 0, ucan.width, ucan.height); } catch (e) { /* abaikan */ } } };

  const render = m => {
    gl.useProgram(PM.p); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h);
    upUseTex(gl, 0, tA); upUseTex(gl, 1, tB); gl.uniform1i(PM.u.a, 0); gl.uniform1i(PM.u.b, 1); gl.uniform1f(PM.u.m, m); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    E.final(E.midsSync(tM), TT, 0, 0, pl.ow, pl.oh, upCas(o), upUsm(o));
    track.requestFrame && track.requestFrame();
  };
  const upload = t => { upUseTex(gl, 0, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v); };

  return new Promise((resolve, reject) => {
    let done = false, first = true, lastMT = -1, diffs = [], frameDur = 1 / 30, timers = [], ticks = 0, t0 = 0, uiT = 0, pvT = 0;
    const finish = async (ok, err) => {
      if (done) return; done = true; timers.forEach(clearTimeout); clearInterval(uiT); clearInterval(pvT);
      v.pause(); UP.stop = null;
      const stopped = new Promise(r => { rec.onstop = r; }); try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { /* abaikan */ } await stopped;
      try { track.stop(); actx && actx.close(); const le = gl.getExtension('WEBGL_lose_context'); le && le.loseContext(); } catch (e) { /* abaikan */ }
      v.removeAttribute('src'); v.load();
      if (err) return reject(err);
      if (!ok) return resolve(null);
      const blob = new Blob(chunks, { type: (rec.mimeType || mime || 'video/webm').split(';')[0] });
      if (blob.size < 1000) return reject(upErr('Perekaman menghasilkan file kosong. Coba skala / FPS lebih kecil atau browser lain.'));
      resolve({ blob, ow: pl.ow, oh: pl.oh, eff: pl.eff, fps: Math.round(1 / frameDur * N), ext: /mp4/.test(blob.type) ? 'mp4' : 'webm' });
    };
    UP.stop = () => finish(false);
    v.onerror = () => finish(false, upErr('Video berhenti karena error saat diputar.'));
    v.onended = () => { const wait = frameDur * 1000 * 1.3 + 200; setTimeout(() => { if (done) return; try { render(1); } catch (e) { /* abaikan */ } finish(true); }, wait); };
    const cb = (now, meta) => {
      if (done) return;
      try {
        if (lastMT >= 0 && meta.mediaTime > lastMT) { diffs.push(meta.mediaTime - lastMT); if (diffs.length > 15) diffs.shift(); const s = diffs.slice().sort((a, b) => a - b); frameDur = s[s.length >> 1]; }
        lastMT = meta.mediaTime;
        if (first) { upload(tA); upload(tB); first = false; } else { const t = tA; tA = tB; tB = t; upload(tB); }
        timers.forEach(clearTimeout); timers = [];
        if (N === 1) { render(1); ticks++; }
        else { const step = frameDur * 1000 / N / (v.playbackRate || 1); for (let k = 0; k < N; k++) timers.push(setTimeout(() => { if (!done) { render(k / N); ticks++; } }, k * step)); }
      } catch (e) { return finish(false, upErr('Pemrosesan GPU gagal: ' + (e.message || e))); }
      v.requestVideoFrameCallback(cb);
    };
    rec.start(1000);
    v.requestVideoFrameCallback(cb);
    v.play().then(() => {
      t0 = performance.now();
      pvT = setInterval(drawPrev, 400);
      uiT = setInterval(() => { const sec = (performance.now() - t0) / 1000; upSt(`${UP.cdnSrc ? 'File asli di DropToCDN: ' + UP.cdnSrc + '\n' : ''}2/3 Memproses & merekam real-time… ${Math.round(v.currentTime / (v.duration || 1) * 100)}% · ${Math.round(1 / frameDur)} fps asli → ${Math.round(ticks / Math.max(sec, .1))} fps keluar${mime ? '' : ' (format bawaan browser)'}`); }, 500);
    }).catch(() => finish(false, upErr('Browser menolak memutar video otomatis. Tekan tombol proses lagi (setelah menyentuh halaman) lalu coba lagi.')));
  });
}
