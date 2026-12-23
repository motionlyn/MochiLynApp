// MochiEngine - mesin catur C++ (port setia dari catur-engine.js milik website MochiLyn).
// Aturan, evaluasi, tabel transposisi, killer/history, LMR, null-move, quiescence, noise & bonus sama dengan versi JS,
// tetapi jalan native sehingga jauh lebih dalam per detik. Hasil SELALU divalidasi lagi oleh JS sebelum dipakai.
#pragma once
#include <string>
#include <vector>
#include <cstdint>

namespace mochi {

struct ThinkOptions {
    std::string startFen;              // kosong = posisi awal
    std::vector<std::string> moves;    // langkah UCI dari posisi awal
    int depth = 6;
    int timeMs = 1500;
    int noise = 0;
    double lengah = 0.0;               // peluang "lengah" (sengaja main kurang kuat)
    bool easy = false;                 // level easy: lengah = langkah acak
    std::vector<std::pair<std::string, int>> bonus;  // bonus langkah (data gameplay)
};

struct ThinkResult {
    std::string uci;                   // kosong = tidak ada langkah legal
    int score = 0;
    int depth = 0;
    long long nodes = 0;
    std::string jenis;                 // satu | lengah | cari
};

ThinkResult think(const ThinkOptions& o);
void requestStop();                    // hentikan pencarian yang sedang jalan (aman dipanggil dari thread lain)

}  // namespace mochi
