// MochiEngine - lihat chess.h
#include "chess.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdlib>
#include <cstring>
#include <random>

namespace mochi {
namespace {

enum { P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6 };
const int FDBL = 1 << 17, FEP = 1 << 18, FCAS = 1 << 19;
const char* START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const int NOFF[8] = {-33, -31, -18, -14, 14, 18, 31, 33};
const int KOFF[8] = {-17, -16, -15, -1, 1, 15, 16, 17};
const int BOFF[4] = {-17, -15, 15, 17};
const int ROFF[4] = {-16, -1, 1, 16};
const int PRO_ALL[4] = {5, 4, 3, 2};
const int PRO_Q[1] = {5};
uint8_t CASM[128];

uint64_t ZP[16 * 128], ZC[16], ZE[8], ZT;
bool zInit = false;

uint64_t splitmix(uint64_t& x) {
    uint64_t z = (x += 0x9e3779b97f4a7c15ULL);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
    return z ^ (z >> 31);
}
void initTables() {
    if (zInit) return;
    zInit = true;
    uint64_t s = 0x9e3779b97f4a7c15ULL;
    for (auto& v : ZP) v = splitmix(s);
    for (auto& v : ZC) v = splitmix(s);
    for (auto& v : ZE) v = splitmix(s);
    ZT = splitmix(s);
    std::memset(CASM, 15, sizeof(CASM));
    CASM[0] = 13; CASM[7] = 14; CASM[4] = 12; CASM[112] = 7; CASM[119] = 11; CASM[116] = 3;
}

inline int sqOf(const char* n) { return (n[0] - 'a') + (n[1] - '1') * 16; }
inline std::string sqName(int s) { std::string r; r += char('a' + (s & 7)); r += char('1' + (s >> 4)); return r; }

struct Pos {
    int8_t b[128];
    int turn = 0, cas = 0, ep = -1, half = 0, full = 1, n = 0;
    int ksq[2] = {4, 116};
    uint64_t h = 0;
    int uM[2048]; int8_t uCap[2048]; uint8_t uCas[2048]; int16_t uEp[2048]; int16_t uHalf[2048]; uint64_t uH[2048];

    Pos() { setFen(START_FEN); }

    void setFen(const std::string& fen) {
        std::memset(b, 0, sizeof(b));
        std::vector<std::string> f; { std::string cur; for (char c : fen) { if (c == ' ' || c == '\t' || c == '\n') { if (!cur.empty()) { f.push_back(cur); cur.clear(); } } else cur += c; } if (!cur.empty()) f.push_back(cur); }
        if (f.empty()) f.push_back("8/8/8/8/8/8/8/8");
        int sq = 112;
        for (char ch : f[0]) {
            if (ch == '/') sq -= 24;
            else if (ch >= '1' && ch <= '8') sq += ch - '0';
            else {
                char lc = (ch >= 'A' && ch <= 'Z') ? char(ch - 'A' + 'a') : ch;
                const char* pcs = "pnbrqk"; const char* at = std::strchr(pcs, lc);
                if (!at || sq < 0 || (sq & 0x88)) { sq++; continue; }
                int t = int(at - pcs) + 1, c = (ch >= 'A' && ch <= 'Z') ? 0 : 1;
                b[sq] = int8_t(t | (c << 3)); if (t == K) ksq[c] = sq; sq++;
            }
        }
        turn = (f.size() > 1 && f[1] == "b") ? 1 : 0;
        std::string cs = f.size() > 2 ? f[2] : "-";
        cas = (cs.find('K') != std::string::npos ? 1 : 0) | (cs.find('Q') != std::string::npos ? 2 : 0) | (cs.find('k') != std::string::npos ? 4 : 0) | (cs.find('q') != std::string::npos ? 8 : 0);
        ep = (f.size() > 3 && f[3] != "-" && f[3].size() >= 2) ? sqOf(f[3].c_str()) : -1;
        half = f.size() > 4 ? std::atoi(f[4].c_str()) : 0; full = f.size() > 5 ? std::max(1, std::atoi(f[5].c_str())) : 1; n = 0;
        uint64_t hh = 0;
        for (int s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } int p = b[s]; if (p) hh ^= ZP[p * 128 + s]; }
        hh ^= ZC[cas];
        if (ep >= 0) hh ^= ZE[ep & 7];
        if (turn) hh ^= ZT;
        h = hh;
    }

    bool attacked(int sq, int by) const {
        if (by == 0) {
            if (!((sq - 15) & 0x88) && b[sq - 15] == P) return true;
            if (!((sq - 17) & 0x88) && b[sq - 17] == P) return true;
        } else {
            if (!((sq + 15) & 0x88) && b[sq + 15] == (P | 8)) return true;
            if (!((sq + 17) & 0x88) && b[sq + 17] == (P | 8)) return true;
        }
        const int base = by << 3;
        for (int i = 0; i < 8; i++) {
            int t = sq + NOFF[i]; if (!(t & 0x88) && b[t] == (N | base)) return true;
            t = sq + KOFF[i]; if (!(t & 0x88) && b[t] == (K | base)) return true;
        }
        for (int i = 0; i < 4; i++) {
            int t = sq + BOFF[i];
            while (!(t & 0x88)) { int p = b[t]; if (p) { if (p == (B | base) || p == (Q | base)) return true; break; } t += BOFF[i]; }
            t = sq + ROFF[i];
            while (!(t & 0x88)) { int p = b[t]; if (p) { if (p == (R | base) || p == (Q | base)) return true; break; } t += ROFF[i]; }
        }
        return false;
    }
    bool inCheck() const { return attacked(ksq[turn], turn ^ 1); }

    int gen(int* out, bool caps) const {
        const int us = turn, them = us ^ 1; int cnt = 0;
        for (int sq = 0; sq < 128; sq++) {
            if (sq & 0x88) { sq += 7; continue; }
            int p = b[sq]; if (!p || (p >> 3) != us) continue;
            int t = p & 7;
            if (t == P) {
                const int dir = us ? -16 : 16, r = sq >> 4, promoR = us ? 1 : 6, startR = us ? 6 : 1;
                int to = sq + dir;
                if (!(to & 0x88) && !b[to]) {
                    if (r == promoR) { int np = caps ? 1 : 4; const int* pr = caps ? PRO_Q : PRO_ALL; for (int i = 0; i < np; i++) out[cnt++] = sq | (to << 7) | (pr[i] << 14); }
                    else if (!caps) { out[cnt++] = sq | (to << 7); if (r == startR && !b[to + dir]) out[cnt++] = sq | ((to + dir) << 7) | FDBL; }
                }
                for (int k = -1; k <= 1; k += 2) {
                    to = sq + dir + k; if (to & 0x88) continue;
                    int tp = b[to];
                    if (tp && (tp >> 3) == them) {
                        if (r == promoR) { int np = caps ? 1 : 4; const int* pr = caps ? PRO_Q : PRO_ALL; for (int i = 0; i < np; i++) out[cnt++] = sq | (to << 7) | (pr[i] << 14); }
                        else out[cnt++] = sq | (to << 7);
                    } else if (!tp && to == ep) out[cnt++] = sq | (to << 7) | FEP;
                }
            } else if (t == N || t == K) {
                const int* offs = t == N ? NOFF : KOFF;
                for (int i = 0; i < 8; i++) {
                    int to = sq + offs[i]; if (to & 0x88) continue;
                    int tp = b[to];
                    if (!tp) { if (!caps) out[cnt++] = sq | (to << 7); } else if ((tp >> 3) == them) out[cnt++] = sq | (to << 7);
                }
                if (t == K && !caps && sq == (us ? 116 : 4)) {
                    int rights = us ? cas >> 2 : cas & 3;
                    if ((rights & 1) && !b[sq + 1] && !b[sq + 2] && !attacked(sq, them) && !attacked(sq + 1, them) && !attacked(sq + 2, them)) out[cnt++] = sq | ((sq + 2) << 7) | FCAS;
                    if ((rights & 2) && !b[sq - 1] && !b[sq - 2] && !b[sq - 3] && !attacked(sq, them) && !attacked(sq - 1, them) && !attacked(sq - 2, them)) out[cnt++] = sq | ((sq - 2) << 7) | FCAS;
                }
            } else {
                const int* offs = t == B ? BOFF : t == R ? ROFF : KOFF; const int no = t == B ? 4 : t == R ? 4 : 8;
                for (int i = 0; i < no; i++) {
                    int to = sq + offs[i];
                    while (!(to & 0x88)) {
                        int tp = b[to];
                        if (!tp) { if (!caps) out[cnt++] = sq | (to << 7); }
                        else { if ((tp >> 3) == them) out[cnt++] = sq | (to << 7); break; }
                        to += offs[i];
                    }
                }
            }
        }
        return cnt;
    }

    void make(int m) {
        const int from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, p = b[from], us = turn, k = n++;
        int cap = b[to];
        uM[k] = m; uCas[k] = uint8_t(cas); uEp[k] = int16_t(ep); uHalf[k] = int16_t(half); uH[k] = h;
        uint64_t hh = h;
        if (ep >= 0) hh ^= ZE[ep & 7];
        hh ^= ZC[cas];
        hh ^= ZP[p * 128 + from];
        b[from] = 0;
        if (m & FEP) {
            int cs = to + (us ? 16 : -16); cap = b[cs]; b[cs] = 0;
            hh ^= ZP[cap * 128 + cs];
        } else if (cap) hh ^= ZP[cap * 128 + to];
        uCap[k] = int8_t(cap);
        int np = promo ? (promo | (us << 3)) : p;
        b[to] = int8_t(np); hh ^= ZP[np * 128 + to];
        if (m & FCAS) {
            int rf, rt;
            if ((to & 7) == 6) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
            int rk = b[rf]; b[rf] = 0; b[rt] = int8_t(rk);
            hh ^= ZP[rk * 128 + rf] ^ ZP[rk * 128 + rt];
        }
        if ((p & 7) == K) ksq[us] = to;
        cas &= CASM[from] & CASM[to];
        ep = -1;
        if (m & FDBL) {
            int e = (from + to) >> 1, en = P | ((us ^ 1) << 3);
            if ((!((to - 1) & 0x88) && b[to - 1] == en) || (!((to + 1) & 0x88) && b[to + 1] == en)) ep = e;
        }
        if (ep >= 0) hh ^= ZE[ep & 7];
        hh ^= ZC[cas];
        hh ^= ZT;
        h = hh;
        if ((p & 7) == P || cap) half = 0; else half++;
        if (us) full++;
        turn ^= 1;
    }
    void unmake() {
        const int k = --n, m = uM[k], from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7;
        turn ^= 1; const int us = turn;
        int p = promo ? (P | (us << 3)) : b[to];
        b[from] = int8_t(p);
        if (m & FEP) { b[to] = 0; b[to + (us ? 16 : -16)] = uCap[k]; } else b[to] = uCap[k];
        if (m & FCAS) {
            int rf, rt;
            if ((to & 7) == 6) { rf = from + 3; rt = from + 1; } else { rf = from - 4; rt = from - 1; }
            b[rf] = b[rt]; b[rt] = 0;
        }
        if ((p & 7) == K) ksq[us] = from;
        cas = uCas[k]; ep = uEp[k]; half = uHalf[k]; h = uH[k];
        if (us) full--;
    }
    void makeNull() {
        const int k = n++;
        uM[k] = 0; uCas[k] = uint8_t(cas); uEp[k] = int16_t(ep); uHalf[k] = int16_t(half); uH[k] = h;
        if (ep >= 0) { h ^= ZE[ep & 7]; ep = -1; }
        h ^= ZT; turn ^= 1; half++;
    }
    void unmakeNull() {
        const int k = --n; turn ^= 1;
        cas = uCas[k]; ep = uEp[k]; half = uHalf[k]; h = uH[k];
    }
    std::vector<int> legal() {
        int tmp[256]; const int us = turn; std::vector<int> out; int cnt = gen(tmp, false);
        for (int i = 0; i < cnt; i++) { make(tmp[i]); if (!attacked(ksq[us], us ^ 1)) out.push_back(tmp[i]); unmake(); }
        return out;
    }
    std::string uci(int m) const { int pr = (m >> 14) & 7; std::string s = sqName(m & 127) + sqName((m >> 7) & 127); if (pr) s += "nbrq"[pr - 2]; return s; }
    int parse(const std::string& u) {
        if (u.size() < 4) return 0;
        int f = sqOf(u.c_str()), t = sqOf(u.c_str() + 2), pr = 0;
        if (u.size() > 4) { const char* at = std::strchr("nbrq", u[4]); if (at && u[4]) pr = int(at - "nbrq") + 2; }
        for (int m : legal()) if ((m & 127) == f && ((m >> 7) & 127) == t && ((m >> 14) & 7) == pr) return m;
        return 0;
    }
    bool insufficient() const {
        int minors = 0, bish = 0, bc = -1; bool same = true;
        for (int s = 0; s < 128; s++) {
            if (s & 0x88) { s += 7; continue; }
            int t = b[s] & 7; if (!t || t == K) continue;
            if (t == P || t == R || t == Q) return false;
            minors++;
            if (t == B) { bish++; int c = ((s & 7) + (s >> 4)) & 1; if (bc < 0) bc = c; else if (bc != c) same = false; }
        }
        return minors <= 1 || (minors == bish && same);
    }
};

// ---------- Evaluasi ----------
const int VAL[7] = {0, 100, 320, 330, 500, 900, 0}, PH[7] = {0, 0, 1, 1, 2, 4, 0};
const int PP[64] = {0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0};
const int PN[64] = {-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50};
const int PB[64] = {-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20};
const int PR[64] = {0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0};
const int PQ[64] = {-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20};
const int KMG[64] = {-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20};
const int KEG[64] = {-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50};
const int* PST[7] = {nullptr, PP, PN, PB, PR, PQ, nullptr};

int evaluate(const Pos& pos) {
    const int8_t* b = pos.b; int s0 = 0, s1 = 0, m0 = 0, m1 = 0, ph = 0, bw = 0, bb = 0, k0 = 0, k1 = 0, g0 = 0, g1 = 0;
    for (int sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        int p = b[sq]; if (!p) continue;
        int t = p & 7, f = sq & 7, r = sq >> 4;
        ph += PH[t];
        if (p < 8) {
            int i = (7 - r) * 8 + f;
            if (t == K) { k0 = KMG[i]; g0 = KEG[i]; } else { m0 += VAL[t]; s0 += PST[t][i]; if (t == B) bw++; }
        } else {
            int i = r * 8 + f;
            if (t == K) { k1 = KMG[i]; g1 = KEG[i]; } else { m1 += VAL[t]; s1 += PST[t][i]; if (t == B) bb++; }
        }
    }
    if (ph > 24) ph = 24;
    int sc = (m0 + s0) - (m1 + s1) + (bw > 1 ? 30 : 0) - (bb > 1 ? 30 : 0) + (((k0 - k1) * ph + (g0 - g1) * (24 - ph)) / 24);
    int md = m0 - m1;
    if (ph <= 10 && (md >= 300 || md <= -300)) {
        int w = md > 0 ? 0 : 1, lk = pos.ksq[1 - w], wk = pos.ksq[w];
        int lf = lk & 7, lr = lk >> 4;
        int cd = std::max(3 - lf, lf - 4) + std::max(3 - lr, lr - 4);
        int kd = std::max(std::abs(lf - (wk & 7)), std::abs(lr - (wk >> 4)));
        int bon = cd * 10 + (7 - kd) * 6;
        sc += w == 0 ? bon : -bon;
    }
    return pos.turn ? -sc : sc;
}

// ---------- Pencarian ----------
const int TTN = 1 << 18, MATE = 30000, INF = 32000;
struct TTE { uint64_t key; int move; int d; };
std::atomic<bool> g_cancel(false);

struct Searcher {
    Pos* pos = nullptr;
    std::vector<TTE> TT;
    int MV[80][256], SC[80][256];
    int KIL[160];
    std::vector<int> HIST;
    long long nodes = 0; bool stop = false;
    std::chrono::steady_clock::time_point deadline; bool hasDeadline = false;

    Searcher() : TT(TTN), HIST(2 * 128 * 128, 0) { std::memset(KIL, 0, sizeof(KIL)); std::memset(MV, 0, sizeof(MV)); std::memset(SC, 0, sizeof(SC)); for (auto& e : TT) { e.key = 0; e.move = 0; e.d = 0; } }

    bool timeUp() { return g_cancel.load() || (hasDeadline && std::chrono::steady_clock::now() > deadline); }
    bool repeated() const {
        int lim = std::max(0, pos->n - pos->half);
        for (int i = pos->n - 2; i >= lim; i -= 2) if (pos->uH[i] == pos->h) return true;
        return false;
    }
    bool hasPieces() const {
        const int8_t* b = pos->b; int us = pos->turn;
        for (int s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } int p = b[s]; if (p && (p >> 3) == us) { int t = p & 7; if (t != P && t != K) return true; } }
        return false;
    }
    int qs(int alpha, int beta, int ply) {
        if ((++nodes & 1023) == 0 && timeUp()) stop = true;
        if (stop) return 0;
        int stand = evaluate(*pos);
        if (ply >= 70) return stand;
        if (stand >= beta) return stand;
        if (stand > alpha) alpha = stand;
        int* mv = MV[ply]; int* sc = SC[ply]; int nm = pos->gen(mv, true), us = pos->turn;
        for (int i = 0; i < nm; i++) {
            int m = mv[i], cp = pos->b[(m >> 7) & 127];
            sc[i] = (m & FEP ? 100 : VAL[cp & 7]) * 10 - (pos->b[m & 127] & 7) + (((m >> 14) & 7) ? 8000 : 0);
        }
        for (int i = 0; i < nm; i++) {
            int bi = i; for (int j = i + 1; j < nm; j++) if (sc[j] > sc[bi]) bi = j;
            if (bi != i) { std::swap(mv[i], mv[bi]); std::swap(sc[i], sc[bi]); }
            int m = mv[i];
            if (!((m >> 14) & 7)) { int cp = pos->b[(m >> 7) & 127]; if (stand + (m & FEP ? 100 : VAL[cp & 7]) + 200 < alpha) continue; }
            pos->make(m);
            if (pos->attacked(pos->ksq[us], us ^ 1)) { pos->unmake(); continue; }
            int s = -qs(-beta, -alpha, ply + 1);
            pos->unmake();
            if (stop) return 0;
            if (s > alpha) { alpha = s; if (s >= beta) return s; }
        }
        return alpha;
    }
    int ab(int depth, int alpha, int beta, int ply, bool nullOk) {
        if ((++nodes & 1023) == 0 && timeUp()) stop = true;
        if (stop) return 0;
        if (pos->n > 2030) return evaluate(*pos);
        if (ply > 0 && (pos->half >= 100 || repeated() || pos->insufficient())) return 0;
        bool inChk = pos->inCheck();
        if (inChk) depth++;
        if (depth <= 0) return qs(alpha, beta, ply);
        if (ply >= 70) return evaluate(*pos);
        bool pv = beta - alpha > 1; uint64_t hk = pos->h; size_t ti = size_t(hk & (TTN - 1));
        int ttMove = 0;
        if (TT[ti].key == hk) {
            ttMove = TT[ti].move; int d = TT[ti].d, td = (d >> 16) & 255, fl = (d >> 24) & 3; int ts = int16_t(d & 0xffff);
            if (ts > MATE - 200) ts -= ply; else if (ts < -MATE + 200) ts += ply;
            if (td >= depth && ply > 0 && !pv) { if (fl == 0) return ts; if (fl == 1 && ts >= beta) return ts; if (fl == 2 && ts <= alpha) return ts; }
        }
        if (!pv && !inChk && nullOk && depth >= 3 && hasPieces()) {
            pos->makeNull(); int s = -ab(depth - 3, -beta, -beta + 1, ply + 1, false); pos->unmakeNull();
            if (stop) return 0;
            if (s >= beta) return s >= MATE - 200 ? beta : s;
        }
        int us = pos->turn; int* mv = MV[ply]; int* sc = SC[ply]; int nm = pos->gen(mv, false);
        for (int i = 0; i < nm; i++) {
            int m = mv[i], to = (m >> 7) & 127, cp = pos->b[to], pr = (m >> 14) & 7, s;
            if (m == ttMove) s = 10000000;
            else if (cp || (m & FEP)) s = 1000000 + (m & FEP ? 100 : VAL[cp & 7]) * 10 - (pos->b[m & 127] & 7);
            else if (pr) s = 900000 + pr;
            else if (m == KIL[ply * 2]) s = 800000;
            else if (m == KIL[ply * 2 + 1]) s = 790000;
            else s = HIST[us * 16384 + (m & 127) * 128 + to];
            sc[i] = s;
        }
        int best = -INF, bestM = 0, legalN = 0, flag = 2;
        for (int i = 0; i < nm; i++) {
            int bi = i; for (int j = i + 1; j < nm; j++) if (sc[j] > sc[bi]) bi = j;
            if (bi != i) { std::swap(mv[i], mv[bi]); std::swap(sc[i], sc[bi]); }
            int m = mv[i];
            pos->make(m);
            if (pos->attacked(pos->ksq[us], us ^ 1)) { pos->unmake(); continue; }
            legalN++;
            bool quiet = !pos->uCap[pos->n - 1] && !((m >> 14) & 7);
            int s;
            if (legalN == 1) s = -ab(depth - 1, -beta, -alpha, ply + 1, true);
            else {
                int r = 0;
                if (depth >= 3 && legalN > 4 && quiet && !inChk) r = legalN > 10 ? 2 : 1;
                s = -ab(depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
                if (s > alpha && (r > 0 || s < beta)) s = -ab(depth - 1, -beta, -alpha, ply + 1, true);
            }
            pos->unmake();
            if (stop) return 0;
            if (s > best) {
                best = s; bestM = m;
                if (s > alpha) {
                    alpha = s; flag = 0;
                    if (s >= beta) {
                        flag = 1;
                        if (quiet) {
                            if (KIL[ply * 2] != m) { KIL[ply * 2 + 1] = KIL[ply * 2]; KIL[ply * 2] = m; }
                            int hi = us * 16384 + (m & 127) * 128 + ((m >> 7) & 127); HIST[hi] = std::min(700000, HIST[hi] + depth * depth);
                        }
                        break;
                    }
                }
            }
        }
        if (!legalN) return inChk ? -MATE + ply : 0;
        int ss = best; if (ss > MATE - 200) ss += ply; else if (ss < -MATE + 200) ss -= ply;
        TT[ti].key = hk; TT[ti].move = bestM; TT[ti].d = (ss & 0xffff) | (std::min(depth, 255) << 16) | (flag << 24);
        return best;
    }
};

std::mt19937& rng() { static std::mt19937 g(std::random_device{}()); return g; }
double rnd01() { return std::uniform_real_distribution<double>(0.0, 1.0)(rng()); }

}  // namespace

void requestStop() { g_cancel.store(true); }

ThinkResult think(const ThinkOptions& o) {
    initTables();
    g_cancel.store(false);
    ThinkResult res;
    Pos pos; pos.setFen(o.startFen.empty() ? std::string(START_FEN) : o.startFen);
    for (const auto& u : o.moves) { int m = pos.parse(u); if (!m) break; pos.make(m); }
    std::vector<int> moves = pos.legal();
    if (moves.empty()) return res;
    if (moves.size() == 1) { res.uci = pos.uci(moves[0]); res.jenis = "satu"; return res; }

    Searcher* S = new Searcher();
    S->pos = &pos;
    struct Guard { Searcher* s; ~Guard() { delete s; } } guard{S};

    if (o.lengah > 0 && rnd01() < o.lengah) {
        if (o.easy) { res.uci = pos.uci(moves[size_t(rnd01() * moves.size()) % moves.size()]); res.jenis = "lengah"; return res; }
        S->stop = false; S->hasDeadline = false;
        std::vector<std::pair<double, int>> rk;
        for (int m : moves) { pos.make(m); int s = -S->qs(-INF, INF, 1); pos.unmake(); rk.push_back({s + rnd01() * 6, m}); }
        std::sort(rk.begin(), rk.end(), [](const std::pair<double, int>& a, const std::pair<double, int>& b) { return a.first > b.first; });
        size_t top = std::max<size_t>(3, rk.size() / 2);
        size_t idx = 1 + size_t(rnd01() * double(top - 1)); if (idx >= rk.size()) idx = rk.size() - 1;
        res.uci = pos.uci(rk[idx].second); res.jenis = "lengah"; return res;
    }

    // iterative deepening di akar (sama dengan search() JS)
    S->nodes = 0; S->stop = false;
    auto t0 = std::chrono::steady_clock::now();
    S->hasDeadline = o.timeMs > 0; if (S->hasDeadline) S->deadline = t0 + std::chrono::milliseconds(o.timeMs);
    std::vector<int> eb(moves.size(), 0);
    for (size_t i = 0; i < moves.size(); i++) {
        int bo = 0; std::string u = pos.uci(moves[i]);
        for (const auto& kv : o.bonus) if (kv.first == u) { bo = kv.second; break; }
        int nz = o.noise ? int((rnd01() * 2 - 1) * o.noise) : 0;
        eb[i] = bo + nz;
    }
    std::vector<size_t> order(moves.size()); for (size_t i = 0; i < order.size(); i++) order[i] = i;
    size_t bestIdx = 0; int bestScore = 0, doneDepth = 0;
    for (int d = 1; d <= o.depth; d++) {
        int bestEff = -INF; long bi = -1; std::vector<int> sc(moves.size(), 0); std::vector<char> has(moves.size(), 0);
        for (size_t k = 0; k < order.size(); k++) {
            size_t idx = order[k]; int m = moves[idx];
            pos.make(m);
            int s; int low = bestEff - eb[idx];
            if (bi < 0) s = -S->ab(d - 1, -INF, INF, 1, true);
            else { s = -S->ab(d - 1, -low - 1, -low, 1, true); if (s > low && !S->stop) s = -S->ab(d - 1, -INF, -low, 1, true); }
            pos.unmake();
            if (S->stop) break;
            int eff = s + eb[idx]; sc[idx] = eff; has[idx] = 1;
            if (eff > bestEff) { bestEff = eff; bi = long(idx); }
        }
        if (S->stop) break;
        bestIdx = size_t(bi); bestScore = bestEff; doneDepth = d;
        std::stable_sort(order.begin(), order.end(), [&](size_t a, size_t b2) { return (has[b2] ? sc[b2] : -INF) < (has[a] ? sc[a] : -INF); });
        if (std::abs(bestEff) > MATE - 100 && d >= 2) break;
        if (o.timeMs > 0 && std::chrono::steady_clock::now() - t0 > std::chrono::milliseconds(o.timeMs / 2)) break;
    }
    res.uci = pos.uci(moves[bestIdx]); res.score = bestScore; res.depth = doneDepth; res.nodes = S->nodes; res.jenis = "cari";
    return res;
}

}  // namespace mochi
