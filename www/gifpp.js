/* GIF FOTO PROFIL (v138): kecilkan GIF di browser sampai <= batas (mis. 1,2 MB) untuk Admin ke atas.
   Cara: decode frame (WebCodecs ImageDecoder) -> potong persegi -> kecilkan ukuran / kurangi frame -> palet 255 warna (median cut) -> encode GIF (LZW).
   gifShrink(file, maxBytes, onInfo) -> Promise<dataURL>. Error: 'gif_dukung' (browser belum bisa), 'gif_besar' (tetap kebesaran), 'gif_baca'. */
'use strict';
(function () {
  const SZ0 = 128, TR = 255;
  const tick = () => new Promise(r => setTimeout(r, 0));
  const toUrl = bytes => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(new Error('gif_baca')); f.readAsDataURL(new Blob([bytes], { type: 'image/gif' })); });

  async function decodeFrames(file, maxFrames) {
    const dec = new ImageDecoder({ data: await file.arrayBuffer(), type: 'image/gif' });
    await dec.tracks.ready;
    const n = dec.tracks.selectedTrack.frameCount, skip = Math.max(1, Math.ceil(n / maxFrames)), out = [];
    for (let i = 0; i < n; i += skip) {
      const { image } = await dec.decode({ frameIndex: i });
      const c = document.createElement('canvas'); c.width = c.height = SZ0;
      const x = c.getContext('2d', { willReadFrequently: true });
      const w = image.displayWidth, h = image.displayHeight, s = Math.min(w, h);
      x.drawImage(image, (w - s) / 2, (h - s) / 2, s, s, 0, 0, SZ0, SZ0);
      out.push({ c, dur: ((image.duration || 100000) / 1000) * skip });
      image.close();
    }
    dec.close();
    return out;
  }

  // median cut pada histogram 15-bit
  function makePalette(frames) {
    const hist = new Map(), step = Math.max(1, Math.floor(frames.length / 12));
    for (let f = 0; f < frames.length; f += step) {
      const d = frames[f].c.getContext('2d').getImageData(0, 0, SZ0, SZ0).data;
      for (let p = 0; p < d.length; p += 8) {
        if (d[p + 3] < 128) continue;
        const k = ((d[p] >> 3) << 10) | ((d[p + 1] >> 3) << 5) | (d[p + 2] >> 3);
        hist.set(k, (hist.get(k) || 0) + 1);
      }
    }
    const ch = (k, a) => a === 0 ? (k >> 10) & 31 : a === 1 ? (k >> 5) & 31 : k & 31;
    let boxes = [[...hist.keys()]];
    if (!boxes[0].length) boxes = [[0]];
    while (boxes.length < TR) {
      let bi = -1, br = 0, ba = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        for (let a = 0; a < 3; a++) { let lo = 31, hi = 0; for (const k of b) { const v = ch(k, a); if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > br) { br = hi - lo; bi = i; ba = a; } }
      });
      if (bi < 0) break;
      const b = boxes[bi].sort((p, q) => ch(p, ba) - ch(q, ba));
      let tot = 0; for (const k of b) tot += hist.get(k) || 1;
      let acc = 0, cut = 1; for (let i = 0; i < b.length - 1; i++) { acc += hist.get(b[i]) || 1; cut = i + 1; if (acc >= tot / 2) break; }
      boxes.splice(bi, 1, b.slice(0, cut), b.slice(cut));
    }
    const pal = new Uint8Array(768);
    boxes.forEach((b, i) => {
      let r = 0, g = 0, bl = 0, t = 0;
      for (const k of b) { const w = hist.get(k) || 1; r += ch(k, 0) * w; g += ch(k, 1) * w; bl += ch(k, 2) * w; t += w; }
      const e = v => { const q = Math.round(v / t); return (q << 3) | (q >> 2); };
      pal[i * 3] = e(r); pal[i * 3 + 1] = e(g); pal[i * 3 + 2] = e(bl);
    });
    return { pal, n: boxes.length };
  }

  function lzw(idx) {
    const min = 8, clear = 256, eoi = 257, out = [];
    let size = min + 1, next = eoi + 1, cur = 0, bits = 0, dict = new Map();
    const put = c => { cur |= c << bits; bits += size; while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8; } };
    put(clear);
    let pre = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = (pre << 8) | k, v = dict.get(key);
      if (v !== undefined) { pre = v; continue; }
      put(pre);
      if (next >= 4096) { put(clear); dict = new Map(); next = eoi + 1; size = min + 1; }
      else { if (next >= (1 << size)) size++; dict.set(key, next++); }
      pre = k;
    }
    put(pre); put(eoi); if (bits > 0) out.push(cur & 255);
    return out;
  }

  function encode(frames, s, pal) {
    const o = [], u16 = v => { o.push(v & 255, (v >> 8) & 255); };
    for (const ch of 'GIF89a') o.push(ch.charCodeAt(0));
    u16(s); u16(s); o.push(0xF7, 0, 0);
    for (let i = 0; i < 768; i++) o.push(pal[i]);
    o.push(0x21, 0xFF, 0x0B); for (const ch of 'NETSCAPE2.0') o.push(ch.charCodeAt(0)); o.push(3, 1, 0, 0, 0);
    for (const f of frames) {
      o.push(0x21, 0xF9, 4, (2 << 2) | 1); u16(f.cs); o.push(TR, 0);
      o.push(0x2C); u16(0); u16(0); u16(s); u16(s); o.push(0, 8);
      const z = lzw(f.idx);
      for (let i = 0; i < z.length; i += 255) { const part = z.slice(i, i + 255); o.push(part.length); for (const b of part) o.push(b); }
      o.push(0);
    }
    o.push(0x3B);
    return new Uint8Array(o);
  }

  window.gifShrink = async function (file, maxBytes, info) {
    if (typeof ImageDecoder === 'undefined') throw new Error('gif_dukung');
    let frames;
    try { info && info('Membaca GIF…'); frames = await decodeFrames(file, 240); } catch (e) { throw new Error('gif_baca'); }
    if (!frames.length) throw new Error('gif_baca');
    const { pal, n } = makePalette(frames);
    const lut = new Int16Array(32768).fill(-1);
    const near = k => {
      let v = lut[k]; if (v >= 0) return v;
      const r = (((k >> 10) & 31) << 3) | (((k >> 10) & 31) >> 2), g = (((k >> 5) & 31) << 3) | (((k >> 5) & 31) >> 2), b = ((k & 31) << 3) | ((k & 31) >> 2);
      let best = 1e9; v = 0;
      for (let i = 0; i < n; i++) { const dr = pal[i * 3] - r, dg = pal[i * 3 + 1] - g, db = pal[i * 3 + 2] - b, d = dr * dr * 2 + dg * dg * 4 + db * db * 3; if (d < best) { best = d; v = i; } }
      return (lut[k] = v);
    };
    const tries = [[128, 1], [112, 1], [96, 1], [112, 2], [96, 2], [80, 2], [64, 2], [64, 3], [48, 4]];
    for (const [s, st] of tries) {
      info && info(`Mengompres GIF… (${s}px${st > 1 ? ', hemat frame' : ''})`);
      await tick();
      const t = document.createElement('canvas'); t.width = t.height = s;
      const x = t.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
      const out = [];
      for (let i = 0; i < frames.length; i += st) {
        let dur = 0; for (let j = i; j < Math.min(i + st, frames.length); j++) dur += frames[j].dur;
        x.clearRect(0, 0, s, s); x.drawImage(frames[i].c, 0, 0, s, s);
        const d = x.getImageData(0, 0, s, s).data, idx = new Uint8Array(s * s);
        for (let p = 0, q = 0; p < d.length; p += 4, q++) idx[q] = d[p + 3] < 128 ? TR : near(((d[p] >> 3) << 10) | ((d[p + 1] >> 3) << 5) | (d[p + 2] >> 3));
        out.push({ idx, cs: Math.max(2, Math.round(dur / 10)) });
      }
      const bytes = encode(out, s, pal);
      if (bytes.length <= maxBytes) return toUrl(bytes);
    }
    throw new Error('gif_besar');
  };
})();
