// MochiEngine - jembatan JNI (kelas Java: mochilynapp.com.MochiEngine)
#include <jni.h>

#include <unistd.h>

#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

#include "chess.h"

namespace {

std::string toStd(JNIEnv* env, jstring s) {
    if (!s) return std::string();
    const char* c = env->GetStringUTFChars(s, nullptr);
    std::string r(c ? c : "");
    if (c) env->ReleaseStringUTFChars(s, c);
    return r;
}

std::vector<std::string> splitWords(const std::string& s) {
    std::vector<std::string> out; std::string cur;
    for (char c : s) { if (c == ' ' || c == ',' || c == '\n') { if (!cur.empty()) { out.push_back(cur); cur.clear(); } } else cur += c; }
    if (!cur.empty()) out.push_back(cur);
    return out;
}

int b64v(unsigned char c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+' || c == '-') return 62;   // '-' = varian URL-safe
    if (c == '/' || c == '_') return 63;
    return -1;
}

}  // namespace

extern "C" {

// Pencarian langkah terbaik. bonus: "e2e4:12 d2d4:-5". Hasil: "uci|skor|kedalaman|node|jenis" (uci kosong = tidak ada langkah).
JNIEXPORT jstring JNICALL Java_mochilynapp_com_MochiEngine_nChessThink(JNIEnv* env, jclass, jstring jstart, jstring jmoves, jint depth,
                                                                       jint timeMs, jint noise, jdouble lengah, jboolean easy, jstring jbonus) {
    mochi::ThinkOptions o;
    o.startFen = toStd(env, jstart);
    o.moves = splitWords(toStd(env, jmoves));
    o.depth = depth < 1 ? 1 : (depth > 40 ? 40 : depth);
    o.timeMs = timeMs;
    o.noise = noise;
    o.lengah = lengah;
    o.easy = easy == JNI_TRUE;
    for (const auto& w : splitWords(toStd(env, jbonus))) {
        size_t p = w.find(':');
        if (p == std::string::npos) continue;
        o.bonus.push_back({w.substr(0, p), std::atoi(w.c_str() + p + 1)});
    }
    mochi::ThinkResult r = mochi::think(o);
    char buf[160];
    std::snprintf(buf, sizeof(buf), "|%d|%d|%lld|%s", r.score, r.depth, r.nodes, r.jenis.c_str());
    return env->NewStringUTF((r.uci + buf).c_str());
}

JNIEXPORT void JNICALL Java_mochilynapp_com_MochiEngine_nChessStop(JNIEnv*, jclass) { mochi::requestStop(); }

// Dekode base64 (potongan, panjang kelipatan 4 kecuali yang terakhir) langsung ke file descriptor. Hasil: jumlah byte ditulis, -1 = gagal.
JNIEXPORT jint JNICALL Java_mochilynapp_com_MochiEngine_nWriteB64(JNIEnv* env, jclass, jint fd, jstring jdata) {
    if (!jdata || fd < 0) return -1;
    const jsize len = env->GetStringUTFLength(jdata);
    const char* in = env->GetStringUTFChars(jdata, nullptr);
    if (!in) return -1;
    std::vector<unsigned char> out; out.reserve(size_t(len) / 4 * 3 + 3);
    uint32_t acc = 0; int bits = 0;
    for (jsize i = 0; i < len; i++) {
        unsigned char c = static_cast<unsigned char>(in[i]);
        if (c == '=') break;
        int v = b64v(c); if (v < 0) continue;
        acc = (acc << 6) | uint32_t(v); bits += 6;
        if (bits >= 8) { bits -= 8; out.push_back(static_cast<unsigned char>((acc >> bits) & 0xff)); }
    }
    env->ReleaseStringUTFChars(jdata, in);
    size_t done = 0;
    while (done < out.size()) {
        ssize_t w = ::write(fd, out.data() + done, out.size() - done);
        if (w < 0) return -1;
        done += size_t(w);
    }
    return static_cast<jint>(out.size());
}

JNIEXPORT jstring JNICALL Java_mochilynapp_com_MochiEngine_nInfo(JNIEnv* env, jclass) {
#if defined(__aarch64__)
    const char* abi = "arm64-v8a";
#elif defined(__arm__)
    const char* abi = "armeabi-v7a";
#elif defined(__x86_64__)
    const char* abi = "x86_64";
#else
    const char* abi = "native";
#endif
    return env->NewStringUTF((std::string("MochiEngine 1.0 (") + abi + ")").c_str());
}

}  // extern "C"
