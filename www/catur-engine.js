/* CATUR: mesin catur (aturan + bot). Dipakai halaman (aturan, SAN) dan Web Worker (pencarian bot).
   Level bot: easy (sangat lengah), normal (seimbang), hard (90% tidak lengah), op (100% tidak lengah + buku + data gameplay).
   Dimuat lewat <script> di index.html, dan lewat new Worker('catur-engine.js') untuk berpikir tanpa membuat layar macet. */
(function (root) {
'use strict';
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const FDBL = 1 << 17, FEP = 1 << 18, FCAS = 1 << 19;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
const sqName = s => FILES[s & 7] + ((s >> 4) + 1);
const sqOf = n => (n.charCodeAt(0) - 97) + (n.charCodeAt(1) - 49) * 16;
const NOFF = [-33, -31, -18, -14, 14, 18, 31, 33];
const KOFF = [-17, -16, -15, -1, 1, 15, 16, 17];
const BOFF = [-17, -15, 15, 17];
const ROFF = [-16, -1, 1, 16];
const PRO_ALL = [5, 4, 3, 2], PRO_Q = [5];
const CASM = new Uint8Array(128).fill(15);
CASM[0] = 13; CASM[7] = 14; CASM[4] = 12; CASM[112] = 7; CASM[119] = 11; CASM[116] = 3;

/* ---------- Zobrist ---------- */
let seed = 0x9e3779b9;
const rnd32 = () => { seed = (seed + 0x6D2B79F5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) | 0; };
const ZL = new Int32Array(16 * 128), ZH = new Int32Array(16 * 128), CL = new Int32Array(16), CH = new Int32Array(16), EL = new Int32Array(8), EH = new Int32Array(8);
for (let i = 0; i < ZL.length; i++) { ZL[i] = rnd32(); ZH[i] = rnd32(); }
for (let i = 0; i < 16; i++) { CL[i] = rnd32(); CH[i] = rnd32(); }
for (let i = 0; i < 8; i++) { EL[i] = rnd32(); EH[i] = rnd32(); }
const TL = rnd32(), TH = rnd32();

class Pos {
  constructor() {
    this.b = new Int8Array(128); this.turn = 0; this.cas = 0; this.ep = -1; this.half = 0; this.full = 1;
    this.ksq = [4, 116]; this.hl = 0; this.hh = 0; this.n = 0;
    this.uM = new Int32Array(2048); this.uCap = new Int8Array(2048); this.uCas = new Uint8Array(2048); this.uEp = new Int16Array(2048);
    this.uHalf = new Int16Array(2048); this.uHl = new Int32Array(2048); this.uHh = new Int32Array(2048);
    this.setFen(START);
  }
  setFen(fen) {
    this.b.fill(0);
    const f = fen.trim().split(/\s+/); let sq = 112;
    for (const ch of f[0]) {
      if (ch === '/') sq -= 24;
      else if (ch >= '1' && ch <= '8') sq += +ch;
      else {
        const t = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1, c = ch === ch.toUpperCase() ? 0 : 1;
        this.b[sq] = t | (c << 3); if (t === K) this.ksq[c] = sq; sq++;
      }
    }
    this.turn = f[1] === 'b' ? 1 : 0;
    const cs = f[2] || '-'; this.cas = (cs.includes('K') ? 1 : 0) | (cs.includes('Q') ? 2 : 0) | (cs.includes('k') ? 4 : 0) | (cs.includes('q') ? 8 : 0);
    this.ep = f[3] && f[3] !== '-' ? sqOf(f[3]) : -1;
    this.half = +f[4] || 0; this.full = +f[5] || 1; this.n = 0;
    let hl = 0, hh = 0;
    for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = this.b[s]; if (p) { hl ^= ZL[p * 128 + s]; hh ^= ZH[p * 128 + s]; } }
    hl ^= CL[this.cas]; hh ^= CH[this.cas];
    if (this.ep >= 0) { hl ^= EL[this.ep & 7]; hh ^= EH[this.ep & 7]; }
    if (this.turn) { hl ^= TL; hh ^= TH; }
    this.hl = hl; this.hh = hh;
  }
  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) e++; else { if (e) { s += e; e = 0; } const ch = 'pnbrqk'[(p & 7) - 1]; s += p < 8 ? ch.toUpperCase() : ch; }
      }
      if (e) s += e; if (r) s += '/';
    }
    const c = (this.cas & 1 ? 'K' : '') + (this.cas & 2 ? 'Q' : '') + (this.cas & 4 ? 'k' : '') + (this.cas & 8 ? 'q' : '');
    return s + ' ' + (this.turn ? 'b' : 'w') + ' ' + (c || '-') + ' ' + (this.ep >= 0 ? sqName(this.ep) : '-') + ' ' + this.half + ' ' + this.full;
  }
  key() { const f = this.fen().split(' '); return f[0] + ' ' + f[1] + ' ' + f[2]; }
  attacked(sq, by) {
    const b = this.b;
    if (by === 0) {
      if (!((sq - 15) & 0x88) && b[sq - 15] === P) return true;
      if (!((sq - 17) & 0x88) && b[sq - 17] === P) return true;
    } else {
      if (!((sq + 15) & 0x88) && b[sq + 15] === (P | 8)) return true;
      if (!((sq + 17) & 0x88) && b[sq + 17] === (P | 8)) return true;
    }
    const base = by << 3;
    for (let i = 0; i < 8; i++) {
      let t = sq + NOFF[i]; if (!(t & 0x88) && b[t] === (N | base)) return true;
      t = sq + KOFF[i]; if (!(t & 0x88) && b[t] === (K | base)) return true;
    }
    for (let i = 0; i < 4; i++) {
      let t = sq + BOFF[i];
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (B | base) || p === (Q | base)) return true; break; } t += BOFF[i]; }
      t = sq + ROFF[i];
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (R | base) || p === (Q | base)) return true; break; } t += ROFF[i]; }
    }
    return false;
  }
  inCheck() { return this.attacked(this.ksq[this.turn], this.turn ^ 1); }
  gen(out, caps) {
    const b = this.b, us = this.turn, them = us ^ 1; let n = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq]; if (!p || (p >> 3) !== us) continue;
      const t = p & 7;
      if (t === P) {
        const dir = us ? -16 : 16, r = sq >> 4, promoR = us ? 1 : 6, startR = us ? 6 : 1;
        let to = sq + dir;
        if (!b[to]) {
          if (r === promoR) { const pr = caps ? PRO_Q : PRO_ALL; for (let i = 0; i < pr.length; i++) out[n++] = sq | (to << 7) | (pr[i] << 14); }
          else if (!caps) { out[n++] = sq | (to << 7); if (r === startR && !b[to + dir]) out[n++] = sq | ((to + dir) << 7) | FDBL; }
        }
        for (let k = -1; k <= 1; k += 2) {
          to = sq + dir + k; if (to & 0x88) continue;
          const tp = b[to];
          if (tp && (tp >> 3) === them) {
            if (r === promoR) { const pr = caps ? PRO_Q : PRO_ALL; for (let i = 0; i < pr.length; i++) out[n++] = sq | (to << 7) | (pr[i] << 14); }
            else out[n++] = sq | (to << 7);
          } else if (!tp && to === this.ep) out[n++] = sq | (to << 7) | FEP;
        }
      } else if (t === N || t === K) {
        const offs = t === N ? NOFF : KOFF;
        for (let i = 0; i < 8; i++) {
          const to = sq + offs[i]; if (to & 0x88) continue;
          const tp = b[to];
          if (!tp) { if (!caps) out[n++] = sq | (to << 7); } else if ((tp >> 3) === them) out[n++] = sq | (to << 7);
        }
        if (t === K && !caps && sq === (us ? 116 : 4)) {
          const rights = us ? this.cas >> 2 : this.cas & 3;
          if ((rights & 1) && !b[sq + 1] && !b[sq + 2] && !this.attacked(sq, them) && !this.attacked(sq + 1, them) && !this.attacked(sq + 2, them)) out[n++] = sq | ((sq + 2) << 7) | FCAS;
          if ((rights & 2) && !b[sq - 1] && !b[sq - 2] && !b[sq - 3] && !this.attacked(sq, them) && !this.attacked(sq - 1, them) && !this.attacked(sq - 2, them)) out[n++] = sq | ((sq - 2) << 7) | FCAS;
        }
      } else {
        const offs = t === B ? BOFF : t === R ? ROFF : KOFF;
        for (let i = 0; i < offs.length; i++) {
          let to = sq + offs[i];
          while (!(to & 0x88)) {
            const tp = b[to];
            if (!tp) { if (!caps) out[n++] = sq | (to << 7); }
            else { if ((tp >> 3) === them) out[n++] = sq | (to << 7); break; }
            to += offs[i];
          }
        }
      }
    }
    return n;
  }
  make(m) {
    const b = this.b, from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, p = b[from], us = this.turn, n = this.n++;
    let cap = b[to];
    this.uM[n] = m; this.uCas[n] = this.cas; this.uEp[n] = this.ep; this.uHalf[n] = this.half; this.uHl[n] = this.hl; this.uHh[n] = this.hh;
    let hl = this.hl, hh = this.hh;
    if (this.ep >= 0) { hl ^= EL[this.ep & 7]; hh ^= EH[this.ep & 7]; }
    hl ^= CL[this.cas]; hh ^= CH[this.cas];
    hl ^= ZL[p * 128 + from]; hh ^= ZH[p * 128 + from];
    b[from] = 0;
    if (m & FEP) {
      const cs = to + (us ? 16 : -16); cap = b[cs]; b[cs] = 0;
      hl ^= ZL[cap * 128 + cs]; hh ^= ZH[cap * 128 + cs];
    } else if (cap) { hl ^= ZL[cap * 128 + to]; hh ^= ZH[cap * 128 + to]; }
    this.uCap[n] = cap;
    const np = promo ? (promo | (us << 3)) : p;
    b[to] = np; hl ^= ZL[np * 128 + to]; hh ^= ZH[np * 128 + to];
    if (m & FCAS) {
      let rf, rt;
      if ((to & 7) === 6) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
      const rk = b[rf]; b[rf] = 0; b[rt] = rk;
      hl ^= ZL[rk * 128 + rf] ^ ZL[rk * 128 + rt]; hh ^= ZH[rk * 128 + rf] ^ ZH[rk * 128 + rt];
    }
    if ((p & 7) === K) this.ksq[us] = to;
    this.cas &= CASM[from] & CASM[to];
    this.ep = -1;
    if (m & FDBL) {
      const ep = (from + to) >> 1, en = P | ((us ^ 1) << 3);
      if ((!((to - 1) & 0x88) && b[to - 1] === en) || (!((to + 1) & 0x88) && b[to + 1] === en)) this.ep = ep;
    }
    if (this.ep >= 0) { hl ^= EL[this.ep & 7]; hh ^= EH[this.ep & 7]; }
    hl ^= CL[this.cas]; hh ^= CH[this.cas];
    hl ^= TL; hh ^= TH;
    this.hl = hl; this.hh = hh;
    if ((p & 7) === P || cap) this.half = 0; else this.half++;
    if (us) this.full++;
    this.turn ^= 1;
  }
  unmake() {
    const n = --this.n, m = this.uM[n], b = this.b, from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7;
    this.turn ^= 1; const us = this.turn;
    const p = promo ? (P | (us << 3)) : b[to];
    b[from] = p;
    if (m & FEP) { b[to] = 0; b[to + (us ? 16 : -16)] = this.uCap[n]; } else b[to] = this.uCap[n];
    if (m & FCAS) {
      let rf, rt;
      if ((to & 7) === 6) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
      b[rf] = b[rt]; b[rt] = 0;
    }
    if ((p & 7) === K) this.ksq[us] = from;
    this.cas = this.uCas[n]; this.ep = this.uEp[n]; this.half = this.uHalf[n]; this.hl = this.uHl[n]; this.hh = this.uHh[n];
    if (us) this.full--;
  }
  makeNull() {
    const n = this.n++;
    this.uM[n] = 0; this.uCas[n] = this.cas; this.uEp[n] = this.ep; this.uHalf[n] = this.half; this.uHl[n] = this.hl; this.uHh[n] = this.hh;
    if (this.ep >= 0) { this.hl ^= EL[this.ep & 7]; this.hh ^= EH[this.ep & 7]; this.ep = -1; }
    this.hl ^= TL; this.hh ^= TH; this.turn ^= 1; this.half++;
  }
  unmakeNull() {
    const n = --this.n; this.turn ^= 1;
    this.cas = this.uCas[n]; this.ep = this.uEp[n]; this.half = this.uHalf[n]; this.hl = this.uHl[n]; this.hh = this.uHh[n];
  }
  legal() {
    const tmp = new Int32Array(256), us = this.turn, out = [], n = this.gen(tmp, false);
    for (let i = 0; i < n; i++) { this.make(tmp[i]); if (!this.attacked(this.ksq[us], us ^ 1)) out.push(tmp[i]); this.unmake(); }
    return out;
  }
  hasLegal() {
    const tmp = new Int32Array(256), us = this.turn, n = this.gen(tmp, false);
    for (let i = 0; i < n; i++) { this.make(tmp[i]); const ok = !this.attacked(this.ksq[us], us ^ 1); this.unmake(); if (ok) return true; }
    return false;
  }
  uci(m) { const pr = (m >> 14) & 7; return sqName(m & 127) + sqName((m >> 7) & 127) + (pr ? 'nbrq'[pr - 2] : ''); }
  parse(u) {
    if (!u || u.length < 4) return 0;
    const f = sqOf(u.slice(0, 2)), t = sqOf(u.slice(2, 4)), pr = u[4] ? 'nbrq'.indexOf(u[4]) + 2 : 0;
    for (const m of this.legal()) if ((m & 127) === f && ((m >> 7) & 127) === t && ((m >> 14) & 7) === pr) return m;
    return 0;
  }
  san(m) {
    const from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, t = this.b[from] & 7;
    let s;
    if (m & FCAS) s = (to & 7) === 6 ? 'O-O' : 'O-O-O';
    else {
      const cap = this.b[to] || (m & FEP);
      if (t === P) { s = cap ? FILES[from & 7] + 'x' : ''; s += sqName(to); if (promo) s += '=' + 'PNBRQK'[promo - 1]; }
      else {
        s = 'PNBRQK'[t - 1];
        const others = this.legal().filter(o => o !== m && ((o >> 7) & 127) === to && (this.b[o & 127] & 7) === t);
        if (others.length) {
          const sameFile = others.some(o => (o & 7) === (from & 7)), sameRank = others.some(o => ((o & 127) >> 4) === (from >> 4));
          if (!sameFile) s += FILES[from & 7]; else if (!sameRank) s += (from >> 4) + 1; else s += sqName(from);
        }
        if (cap) s += 'x';
        s += sqName(to);
      }
    }
    this.make(m); const chk = this.inCheck(), has = chk ? this.hasLegal() : true; this.unmake();
    return s + (chk ? (has ? '+' : '#') : '');
  }
  insufficient() {
    let minors = 0, bish = 0, bc = -1, same = true;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const t = this.b[s] & 7; if (!t || t === K) continue;
      if (t === P || t === R || t === Q) return false;
      minors++;
      if (t === B) { bish++; const c = ((s & 7) + (s >> 4)) & 1; if (bc < 0) bc = c; else if (bc !== c) same = false; }
    }
    return minors <= 1 || (minors === bish && same);
  }
  repCount() {
    let c = 1; const lim = Math.max(0, this.n - this.half);
    for (let i = this.n - 2; i >= lim; i -= 2) if (this.uHl[i] === this.hl && this.uHh[i] === this.hh) c++;
    return c;
  }
  status() {
    if (!this.hasLegal()) return this.inCheck() ? { over: true, hasil: this.turn ? '1-0' : '0-1', sebab: 'skakmat' } : { over: true, hasil: '1/2', sebab: 'patt' };
    if (this.insufficient()) return { over: true, hasil: '1/2', sebab: 'materi tidak cukup' };
    if (this.half >= 100) return { over: true, hasil: '1/2', sebab: 'aturan 50 langkah' };
    if (this.repCount() >= 3) return { over: true, hasil: '1/2', sebab: 'pengulangan 3 kali' };
    return { over: false };
  }
}

/* ---------- Evaluasi ---------- */
const VAL = [0, 100, 320, 330, 500, 900, 0], PH = [0, 0, 1, 1, 2, 4, 0];
const PP = [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0];
const PN = [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50];
const PB = [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20];
const PR = [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0];
const PQ = [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20];
const KMG = [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20];
const KEG = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];
const PST = [null, PP, PN, PB, PR, PQ, null];

function evaluate(pos) {
  const b = pos.b; let s0 = 0, s1 = 0, m0 = 0, m1 = 0, ph = 0, bw = 0, bb = 0, k0 = 0, k1 = 0, g0 = 0, g1 = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq]; if (!p) continue;
    const t = p & 7, f = sq & 7, r = sq >> 4;
    ph += PH[t];
    if (p < 8) {
      const i = (7 - r) * 8 + f;
      if (t === K) { k0 = KMG[i]; g0 = KEG[i]; } else { m0 += VAL[t]; s0 += PST[t][i]; if (t === B) bw++; }
    } else {
      const i = r * 8 + f;
      if (t === K) { k1 = KMG[i]; g1 = KEG[i]; } else { m1 += VAL[t]; s1 += PST[t][i]; if (t === B) bb++; }
    }
  }
  if (ph > 24) ph = 24;
  let sc = (m0 + s0) - (m1 + s1) + (bw > 1 ? 30 : 0) - (bb > 1 ? 30 : 0) + (((k0 - k1) * ph + (g0 - g1) * (24 - ph)) / 24 | 0);
  const md = m0 - m1;
  if (ph <= 10 && (md >= 300 || md <= -300)) {   // akhir permainan: dorong raja lawan ke tepi, dekatkan raja sendiri
    const w = md > 0 ? 0 : 1, lk = pos.ksq[1 - w], wk = pos.ksq[w];
    const lf = lk & 7, lr = lk >> 4;
    const cd = Math.max(3 - lf, lf - 4) + Math.max(3 - lr, lr - 4);
    const kd = Math.max(Math.abs((lf) - (wk & 7)), Math.abs(lr - (wk >> 4)));
    const bon = cd * 10 + (7 - kd) * 6;
    sc += w === 0 ? bon : -bon;
  }
  return pos.turn ? -sc : sc;
}

/* ---------- Pencarian ---------- */
const TTN = 1 << 18, TT = new Int32Array(TTN * 4);
const MATE = 30000, INF = 32000;
const MV = [], SC = [];
for (let i = 0; i < 80; i++) { MV.push(new Int32Array(256)); SC.push(new Int32Array(256)); }
const KIL = new Int32Array(160), HIST = new Int32Array(2 * 128 * 128);
let nodes = 0, stop = false, deadline = 0, spos = null;

function repeated(pos) {
  const lim = Math.max(0, pos.n - pos.half);
  for (let i = pos.n - 2; i >= lim; i -= 2) if (pos.uHl[i] === pos.hl && pos.uHh[i] === pos.hh) return true;
  return false;
}
function hasPieces(pos) {
  const b = pos.b, us = pos.turn;
  for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = b[s]; if (p && (p >> 3) === us) { const t = p & 7; if (t !== P && t !== K) return true; } }
  return false;
}
function qs(alpha, beta, ply) {
  const pos = spos;
  if ((++nodes & 1023) === 0 && deadline && Date.now() > deadline) stop = true;
  if (stop) return 0;
  const stand = evaluate(pos);
  if (ply >= 70) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const mv = MV[ply], sc = SC[ply], nm = pos.gen(mv, true), us = pos.turn;
  for (let i = 0; i < nm; i++) {
    const m = mv[i], cp = pos.b[(m >> 7) & 127];
    sc[i] = (m & FEP ? 100 : VAL[cp & 7]) * 10 - (pos.b[m & 127] & 7) + (((m >> 14) & 7) ? 8000 : 0);
  }
  for (let i = 0; i < nm; i++) {
    let bi = i; for (let j = i + 1; j < nm; j++) if (sc[j] > sc[bi]) bi = j;
    if (bi !== i) { let t = mv[i]; mv[i] = mv[bi]; mv[bi] = t; t = sc[i]; sc[i] = sc[bi]; sc[bi] = t; }
    const m = mv[i];
    if (!((m >> 14) & 7)) { const cp = pos.b[(m >> 7) & 127]; if (stand + (m & FEP ? 100 : VAL[cp & 7]) + 200 < alpha) continue; }
    pos.make(m);
    if (pos.attacked(pos.ksq[us], us ^ 1)) { pos.unmake(); continue; }
    const s = -qs(-beta, -alpha, ply + 1);
    pos.unmake();
    if (stop) return 0;
    if (s > alpha) { alpha = s; if (s >= beta) return s; }
  }
  return alpha;
}
function ab(depth, alpha, beta, ply, nullOk) {
  const pos = spos;
  if ((++nodes & 1023) === 0 && deadline && Date.now() > deadline) stop = true;
  if (stop) return 0;
  if (ply > 0 && (pos.half >= 100 || repeated(pos) || pos.insufficient())) return 0;
  const inChk = pos.inCheck();
  if (inChk) depth++;
  if (depth <= 0) return qs(alpha, beta, ply);
  if (ply >= 70) return evaluate(pos);
  const pv = beta - alpha > 1, hl = pos.hl, hh = pos.hh, ti = (hl & (TTN - 1)) * 4;
  let ttMove = 0;
  if (TT[ti] === hl && TT[ti + 1] === hh) {
    ttMove = TT[ti + 2]; const d = TT[ti + 3], td = (d >> 16) & 255, fl = (d >> 24) & 3; let ts = (d << 16) >> 16;
    if (ts > MATE - 200) ts -= ply; else if (ts < -MATE + 200) ts += ply;
    if (td >= depth && ply > 0 && !pv) { if (fl === 0) return ts; if (fl === 1 && ts >= beta) return ts; if (fl === 2 && ts <= alpha) return ts; }
  }
  if (!pv && !inChk && nullOk && depth >= 3 && hasPieces(pos)) {
    pos.makeNull(); const s = -ab(depth - 3, -beta, -beta + 1, ply + 1, false); pos.unmakeNull();
    if (stop) return 0;
    if (s >= beta) return s >= MATE - 200 ? beta : s;
  }
  const us = pos.turn, mv = MV[ply], sc = SC[ply], nm = pos.gen(mv, false);
  for (let i = 0; i < nm; i++) {
    const m = mv[i], to = (m >> 7) & 127, cp = pos.b[to], pr = (m >> 14) & 7;
    let s;
    if (m === ttMove) s = 10000000;
    else if (cp || (m & FEP)) s = 1000000 + (m & FEP ? 100 : VAL[cp & 7]) * 10 - (pos.b[m & 127] & 7);
    else if (pr) s = 900000 + pr;
    else if (m === KIL[ply * 2]) s = 800000;
    else if (m === KIL[ply * 2 + 1]) s = 790000;
    else s = HIST[us * 16384 + (m & 127) * 128 + to];
    sc[i] = s;
  }
  let best = -INF, bestM = 0, legal = 0, flag = 2;
  const a0 = alpha;
  for (let i = 0; i < nm; i++) {
    let bi = i; for (let j = i + 1; j < nm; j++) if (sc[j] > sc[bi]) bi = j;
    if (bi !== i) { let t = mv[i]; mv[i] = mv[bi]; mv[bi] = t; t = sc[i]; sc[i] = sc[bi]; sc[bi] = t; }
    const m = mv[i];
    pos.make(m);
    if (pos.attacked(pos.ksq[us], us ^ 1)) { pos.unmake(); continue; }
    legal++;
    const quiet = !pos.uCap[pos.n - 1] && !((m >> 14) & 7);
    let s;
    if (legal === 1) s = -ab(depth - 1, -beta, -alpha, ply + 1, true);
    else {
      let r = 0;
      if (depth >= 3 && legal > 4 && quiet && !inChk) r = legal > 10 ? 2 : 1;
      s = -ab(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
      if (s > alpha && (r > 0 || s < beta)) s = -ab(depth - 1, -beta, -alpha, ply + 1, true);
    }
    pos.unmake();
    if (stop) return 0;
    if (s > best) {
      best = s; bestM = m;
      if (s > alpha) {
        alpha = s; flag = 0;
        if (s >= beta) {
          flag = 1;
          if (quiet) {
            if (KIL[ply * 2] !== m) { KIL[ply * 2 + 1] = KIL[ply * 2]; KIL[ply * 2] = m; }
            const hi = us * 16384 + (m & 127) * 128 + ((m >> 7) & 127); HIST[hi] = Math.min(700000, HIST[hi] + depth * depth);
          }
          break;
        }
      }
    }
  }
  if (!legal) return inChk ? -MATE + ply : 0;
  let ss = best; if (ss > MATE - 200) ss += ply; else if (ss < -MATE + 200) ss -= ply;
  TT[ti] = hl; TT[ti + 1] = hh; TT[ti + 2] = bestM; TT[ti + 3] = (ss & 0xffff) | (Math.min(depth, 255) << 16) | (flag << 24);
  return best;
}

function search(pos, o) {
  spos = pos; nodes = 0; stop = false; TT.fill(0); HIST.fill(0); KIL.fill(0);
  const t0 = Date.now(); deadline = o.time ? t0 + o.time : 0;
  const moves = pos.legal(), eb = moves.map(m => ((o.bonus && o.bonus[pos.uci(m)]) || 0) + (o.noise ? ((Math.random() * 2 - 1) * o.noise) | 0 : 0));
  let order = moves.map((_, i) => i), bestIdx = 0, bestScore = 0, doneDepth = 0;
  const us = pos.turn;
  for (let d = 1; d <= o.depth; d++) {
    let bestEff = -INF, bi = -1; const sc = {};
    for (let k = 0; k < order.length; k++) {
      const idx = order[k], m = moves[idx];
      pos.make(m);
      let s;
      const low = bestEff - eb[idx];
      if (bi < 0) s = -ab(d - 1, -INF, INF, 1, true);
      else { s = -ab(d - 1, -low - 1, -low, 1, true); if (s > low && !stop) s = -ab(d - 1, -INF, -low, 1, true); }
      pos.unmake();
      if (stop) break;
      const eff = s + eb[idx]; sc[idx] = eff;
      if (eff > bestEff) { bestEff = eff; bi = idx; }
    }
    if (stop) break;
    bestIdx = bi; bestScore = bestEff; doneDepth = d;
    order.sort((a, b2) => (sc[b2] === undefined ? -INF : sc[b2]) - (sc[a] === undefined ? -INF : sc[a]));
    if (Math.abs(bestEff) > MATE - 100 && d >= 2) break;
    if (o.time && Date.now() - t0 > o.time * 0.5) break;
  }
  return { move: moves[bestIdx], score: bestScore, depth: doneDepth, nodes };
}
function rank1(pos) {
  spos = pos; stop = false; deadline = 0; const us = pos.turn;
  return pos.legal().map(m => { pos.make(m); const s = -qs(-INF, INF, 1); pos.unmake(); return { m, s: s + Math.random() * 6 }; }).sort((a, b) => b.s - a.s);
}

/* ---------- Level bot ---------- */
const LV = {
  easy:   { lengah: 0.70, depth: 1,  time: 300,  noise: 80, book: 0 },
  normal: { lengah: 0.25, depth: 3,  time: 900,  noise: 25, book: 0.3 },
  hard:   { lengah: 0.10, depth: 6,  time: 1800, noise: 8,  book: 0.85 },
  op:     { lengah: 0,    depth: 18, time: 3500, noise: 0,  book: 1 }
};
function think(d) {
  const pos = new Pos(); pos.setFen(d.start || START);
  for (const u of d.moves || []) { const m = pos.parse(u); if (!m) break; pos.make(m); }
  const L = LV[d.level] || LV.normal, legal = pos.legal();
  if (!legal.length) return { uci: null };
  if (legal.length === 1) return { uci: pos.uci(legal[0]), jenis: 'satu' };
  if (d.book && d.book.length && Math.random() < L.book) {
    const c = d.book.map(u => ({ u, m: pos.parse(u) })).filter(x => x.m).map(x => ({ u: x.u, w: Math.exp(((d.bonus && d.bonus[x.u]) || 0) / 25) }));
    if (c.length) { let t = c.reduce((a, x) => a + x.w, 0) * Math.random(); for (const x of c) { t -= x.w; if (t <= 0) return { uci: x.u, jenis: 'buku' }; } return { uci: c[0].u, jenis: 'buku' }; }
  }
  if (Math.random() < L.lengah) {
    if (d.level === 'easy') return { uci: pos.uci(legal[(Math.random() * legal.length) | 0]), jenis: 'lengah' };
    const rk = rank1(pos), top = Math.max(3, Math.floor(rk.length / 2));
    return { uci: pos.uci(rk[1 + ((Math.random() * (top - 1)) | 0)].m), jenis: 'lengah' };
  }
  const r = search(pos, { depth: L.depth, time: Math.min(L.time, d.time || 1e9), noise: L.noise, bonus: d.bonus });
  return { uci: pos.uci(r.move), skor: r.score, depth: r.depth, nodes: r.nodes, jenis: 'cari' };
}

/* ---------- Buku pembuka (dibangun dari data/catur-buku.json) ---------- */
const BUKU = new Map();
function loadBook(j) {
  BUKU.clear();
  for (const line of (j && j.garis) || []) {
    const pos = new Pos();
    for (const u of line.split(' ')) {
      const m = pos.parse(u); if (!m) break;
      const k = pos.key(); let e = BUKU.get(k); if (!e) BUKU.set(k, e = {});
      e[u] = (e[u] || 0) + 1; pos.make(m);
    }
  }
  return BUKU.size;
}
const bookMoves = pos => { const e = BUKU.get(pos.key()); return e ? Object.keys(e).sort((a, b) => e[b] - e[a]) : []; };

root.Catur = { Pos, START, think, loadBook, bookMoves, LV, sqName, sqOf, evaluate, MATE };
if (typeof document === 'undefined' && typeof importScripts === 'function') {
  root.onmessage = e => {
    const d = e.data;
    try { const r = think(d); r.id = d.id; root.postMessage(r); } catch (err) { root.postMessage({ id: d.id, error: String(err && err.message || err) }); }
  };
}
})(typeof self !== 'undefined' ? self : globalThis);
